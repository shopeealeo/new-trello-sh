// apps/worker/src/routes/workspace-invitations.ts

import { Hono } from 'hono';
import {
  validateAcceptInvitationRequest,
  validateCreateWorkspaceInvitationRequest,
  validateRevokeInvitationRequest,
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
  acceptWorkspaceInvitation,
  createWorkspaceInvitation,
  listWorkspaceInvitations,
  revokeWorkspaceInvitation,
} from '../workspaces/workspace-invitation-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../workspaces/workspace-idempotency.js';

export const workspaceInvitationRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();

workspaceInvitationRoutes.use('*', requireFirebaseAuth());

// GET /workspaces/:workspaceId/invitations
workspaceInvitationRoutes.get(
  '/:workspaceId/invitations',
  requirePermission('workspace.invite_member', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const status = c.req.query('status');
    const parsedStatus = ['pending', 'accepted', 'revoked', 'expired'].includes(
      status ?? '',
    )
      ? (status as 'pending' | 'accepted' | 'revoked' | 'expired')
      : undefined;
    const limit = Number.parseInt(c.req.query('limit') ?? '50', 10);
    const safeLimit = Number.isFinite(limit) ? limit : 50;
    const listOpts: {
      status?: 'pending' | 'accepted' | 'revoked' | 'expired';
      limit: number;
    } = { limit: safeLimit };
    if (parsedStatus) listOpts.status = parsedStatus;

    const invitations = await listWorkspaceInvitations(
      c.env.DB,
      c.req.param('workspaceId'),
      listOpts,
    );
    return success(c, { invitations });
  },
);

// POST /workspaces/:workspaceId/invitations
workspaceInvitationRoutes.post(
  '/:workspaceId/invitations',
  requirePermission('workspace.invite_member', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateWorkspaceInvitationRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      id: input.id,
      email: input.email,
      role: input.role,
      access_scope: input.access_scope,
      expires_in_days: input.expires_in_days,
      workspaceId,
    });
    const guard = await beginIdempotentMutation<{ invitation: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.invitation.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const invitation = await createWorkspaceInvitation({
      db: c.env.DB,
      workspaceId,
      inviterId: subject.user_id,
      inviterName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        email: input.email,
        role: input.role,
        access_scope: input.access_scope,
        expires_in_days: input.expires_in_days ?? 7,
      },
    });
    const response = { invitation, message: 'Undangan berhasil dibuat.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response, 201);
  },
);

// POST /workspaces/:workspaceId/invitations/:invitationId/revoke
workspaceInvitationRoutes.post(
  '/:workspaceId/invitations/:invitationId/revoke',
  requirePermission('workspace.invite_member', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateRevokeInvitationRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');
    const invitationId = c.req.param('invitationId');

    const requestHash = await hashRequestPayload({
      workspaceId, invitationId, action: 'revoke',
    });
    const guard = await beginIdempotentMutation<{ invitation: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'workspace.invitation.revoke',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const invitation = await revokeWorkspaceInvitation({
      db: c.env.DB,
      workspaceId,
      invitationId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { invitation, message: 'Undangan berhasil dicabut.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// --- Standalone accept endpoint (no workspace param because the invitation
//     itself encodes the target). Exposed under its own mount path. ---
export const invitationAcceptRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();

invitationAcceptRoutes.use('*', requireFirebaseAuth());

invitationAcceptRoutes.post('/workspace/:invitationId/accept', async (c) => {
  const subject = await loadPermissionSubject(c);
  const firebaseUser = c.get('firebaseUser');
  if (!firebaseUser) throw Errors.unauthorized();
  const input = validateAcceptInvitationRequest(await parseRequestJson(c));
  const invitationId = c.req.param('invitationId');

  const requestHash = await hashRequestPayload({ invitationId, action: 'accept' });
  const guard = await beginIdempotentMutation<{ invitation: unknown; membership: unknown }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'workspace.invitation.accept',
    requestHash,
  });
  if (guard.kind === 'replay') return success(c, guard.response);

  const result = await acceptWorkspaceInvitation({
    db: c.env.DB,
    invitationId,
    userId: subject.user_id,
    userEmail: subject.email,
    actorName: firebaseUser.displayName ?? null,
  });
  const response = {
    invitation: result.invitation,
    membership: result.membership,
    message: 'Undangan berhasil diterima.',
  };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response);
});
