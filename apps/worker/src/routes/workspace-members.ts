// apps/worker/src/routes/workspace-members.ts

import { Hono } from 'hono';
import {
  validateRemoveWorkspaceMemberRequest,
  validateUpdateWorkspaceMemberRequest,
} from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { parseRequestJson } from '../utils/json.js';
import { one } from '../db/d1.js';
import {
  listWorkspaceMembers,
  removeWorkspaceMember,
  updateWorkspaceMember,
} from '../workspaces/workspace-member-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../workspaces/workspace-idempotency.js';

export const workspaceMemberRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();

workspaceMemberRoutes.use('*', requireFirebaseAuth());

// GET /workspaces/:workspaceId/members
workspaceMemberRoutes.get(
  '/:workspaceId/members',
  requirePermission('workspace.view', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const members = await listWorkspaceMembers(c.env.DB, c.req.param('workspaceId'));
    return success(c, { members });
  },
);

// PATCH /workspaces/:workspaceId/members/:userId
workspaceMemberRoutes.patch(
  '/:workspaceId/members/:userId',
  requirePermission('workspace.manage_roles', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateWorkspaceMemberRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');
    const targetUserId = c.req.param('userId');

    const actorMembership = await one<{ role: 'owner' | 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest' }>(
      c.env.DB
        .prepare(
          `SELECT role FROM workspace_members
            WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
        )
        .bind(workspaceId, subject.user_id),
    );
    if (!actorMembership) {
      throw Errors.forbidden(
        'Anda tidak memiliki izin untuk mengubah peran anggota.',
      );
    }

    const requestHash = await hashRequestPayload({
      workspaceId, targetUserId,
      role: input.role, access_scope: input.access_scope,
    });
    const guard = await beginIdempotentMutation<{ member: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.member.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const member = await updateWorkspaceMember({
      db: c.env.DB,
      workspaceId,
      targetUserId,
      actorUserId: subject.user_id,
      actorRole: actorMembership.role,
      actorName: firebaseUser?.displayName ?? null,
      role: input.role,
      access_scope: input.access_scope,
    });
    const response = { member };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// DELETE /workspaces/:workspaceId/members/:userId
workspaceMemberRoutes.delete(
  '/:workspaceId/members/:userId',
  requirePermission('workspace.remove_member', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateRemoveWorkspaceMemberRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');
    const targetUserId = c.req.param('userId');

    const actorMembership = await one<{ role: 'owner' | 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest' }>(
      c.env.DB
        .prepare(
          `SELECT role FROM workspace_members
            WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
        )
        .bind(workspaceId, subject.user_id),
    );
    if (!actorMembership) {
      throw Errors.forbidden('Anda tidak memiliki izin untuk menghapus anggota.');
    }

    const requestHash = await hashRequestPayload({
      workspaceId, targetUserId, action: 'remove',
    });
    const guard = await beginIdempotentMutation<{ message: string }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.member.remove',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    await removeWorkspaceMember({
      db: c.env.DB,
      workspaceId,
      targetUserId,
      actorUserId: subject.user_id,
      actorRole: actorMembership.role,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { message: 'Anggota berhasil dihapus dari ruang kerja.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
