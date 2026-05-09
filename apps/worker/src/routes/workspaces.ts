// apps/worker/src/routes/workspaces.ts

import { Hono } from 'hono';
import {
  validateCreateWorkspaceRequest,
  validateUpdateWorkspaceRequest,
  validateWorkspaceLifecycleInput,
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
import {
  archiveWorkspace,
  createWorkspace,
  getWorkspaceDetail,
  isActiveMasterAccount,
  listWorkspacesForUser,
  restoreWorkspace,
  softDeleteWorkspace,
  updateWorkspace,
} from '../workspaces/workspace-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../workspaces/workspace-idempotency.js';

export const workspaceRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();

workspaceRoutes.use('*', requireFirebaseAuth());

// --- GET /workspaces ---
workspaceRoutes.get('/', async (c) => {
  const subject = await loadPermissionSubject(c);
  const includeArchived = c.req.query('include_archived') === 'true';
  const workspaces = await listWorkspacesForUser(c.env.DB, subject.user_id, {
    includeArchived,
  });
  return success(c, {
    workspaces,
    can_create_workspace: subject.is_master_account === true,
  });
});

// --- POST /workspaces (master-only, no requirePermission) ---
workspaceRoutes.post('/', async (c) => {
  const subject = await loadPermissionSubject(c);
  if (!subject.is_master_account) {
    throw Errors.forbidden('Anda belum memiliki izin untuk membuat ruang kerja.');
  }

  const body = await parseRequestJson(c);
  const input = validateCreateWorkspaceRequest(body);

  // Live re-check: master status might have been revoked between /me and now.
  const stillMaster = await isActiveMasterAccount(c.env.DB, subject.email);
  if (!stillMaster) {
    throw Errors.forbidden('Anda belum memiliki izin untuk membuat ruang kerja.');
  }

  const requestHash = await hashRequestPayload({
    id: input.id, name: input.name, description: input.description,
  });

  const guard = await beginIdempotentMutation<{ workspace: unknown }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'workspace.create',
    requestHash,
  });
  if (guard.kind === 'replay') {
    return success(c, guard.response);
  }

  const firebaseUser = c.get('firebaseUser');
  const detail = await createWorkspace({
    db: c.env.DB,
    userId: subject.user_id,
    actorName: firebaseUser?.displayName ?? null,
    input: { id: input.id, name: input.name, description: input.description },
  });
  const response = { workspace: detail };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response, 201);
});

// --- GET /workspaces/:workspaceId ---
workspaceRoutes.get(
  '/:workspaceId',
  requirePermission('workspace.view', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const detail = await getWorkspaceDetail(
      c.env.DB,
      subject.user_id,
      c.req.param('workspaceId'),
    );
    if (!detail) {
      throw Errors.forbidden(
        'Ruang kerja tidak ditemukan atau Anda tidak memiliki akses.',
      );
    }
    return success(c, { workspace: detail });
  },
);

// --- PATCH /workspaces/:workspaceId ---
workspaceRoutes.patch(
  '/:workspaceId',
  requirePermission('workspace.update', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const body = await parseRequestJson(c);
    const input = validateUpdateWorkspaceRequest(body);
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      workspaceId,
      name: input.name ?? null,
      description: input.description ?? null,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ workspace: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const updateInput: {
      name?: string;
      description?: string | null;
      expected_revision: number;
    } = { expected_revision: input.expected_revision };
    if (input.name !== undefined) updateInput.name = input.name;
    if (input.description !== undefined) updateInput.description = input.description;

    const detail = await updateWorkspace({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: updateInput,
    });
    const response = { workspace: detail };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// --- POST /workspaces/:workspaceId/archive ---
workspaceRoutes.post(
  '/:workspaceId/archive',
  requirePermission('workspace.update', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateWorkspaceLifecycleInput(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      action: 'archive', workspaceId, expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ workspace: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.archive',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const detail = await archiveWorkspace({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { workspace: detail, message: 'Ruang kerja berhasil diarsipkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// --- POST /workspaces/:workspaceId/restore ---
workspaceRoutes.post(
  '/:workspaceId/restore',
  requirePermission('workspace.update', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateWorkspaceLifecycleInput(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      action: 'restore', workspaceId, expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ workspace: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.restore',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const detail = await restoreWorkspace({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { workspace: detail, message: 'Ruang kerja berhasil dipulihkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// --- DELETE /workspaces/:workspaceId (soft delete) ---
workspaceRoutes.delete(
  '/:workspaceId',
  requirePermission('workspace.delete', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateWorkspaceLifecycleInput(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      action: 'delete', workspaceId, expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ workspace: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.delete',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const detail = await softDeleteWorkspace({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { workspace: detail, message: 'Ruang kerja berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
