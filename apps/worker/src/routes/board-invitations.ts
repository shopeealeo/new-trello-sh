// apps/worker/src/routes/board-invitations.ts

import { Hono } from 'hono';
import {
  validateAcceptBoardInvitationRequest,
  validateCreateBoardInvitationRequest,
  validateRevokeBoardInvitationRequest,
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
  acceptBoardInvitation,
  createBoardInvitation,
  listBoardInvitations,
  revokeBoardInvitation,
} from '../boards/board-invitation-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../boards/board-idempotency.js';

async function loadBoardMeta(
  c: import('hono').Context<{ Bindings: Env; Variables: PermissionVariables }>,
  boardId: string,
): Promise<{ workspace_id: string; name: string }> {
  const row = await one<{ workspace_id: string; name: string }>(
    c.env.DB
      .prepare(
        `SELECT workspace_id, name FROM boards WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(boardId),
  );
  if (!row) {
    throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return row;
}

export const boardInvitationRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardInvitationRoutes.use('*', requireFirebaseAuth());

boardInvitationRoutes.get(
  '/:boardId/invitations',
  requirePermission('board.invite_member', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const status = c.req.query('status');
    const parsed = ['pending', 'accepted', 'revoked', 'expired'].includes(status ?? '')
      ? (status as 'pending' | 'accepted' | 'revoked' | 'expired')
      : undefined;
    const limit = Number.parseInt(c.req.query('limit') ?? '50', 10);
    const opts: { status?: 'pending' | 'accepted' | 'revoked' | 'expired'; limit: number } = {
      limit: Number.isFinite(limit) ? limit : 50,
    };
    if (parsed) opts.status = parsed;
    const invitations = await listBoardInvitations(
      c.env.DB, c.req.param('boardId'), opts,
    );
    return success(c, { invitations });
  },
);

boardInvitationRoutes.post(
  '/:boardId/invitations',
  requirePermission('board.invite_member', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateBoardInvitationRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const meta = await loadBoardMeta(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, id: input.id, email: input.email, role: input.role,
      permissions_json: input.permissions_json,
      expires_in_days: input.expires_in_days,
    });
    const guard = await beginIdempotentMutation<{ invitation: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.invitation.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const invitation = await createBoardInvitation({
      db: c.env.DB,
      workspaceId: meta.workspace_id,
      boardId,
      boardName: meta.name,
      inviterId: subject.user_id,
      inviterName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        email: input.email,
        role: input.role,
        permissions_json: input.permissions_json,
        expires_in_days: input.expires_in_days,
      },
    });
    const response = { invitation, message: 'Undangan papan berhasil dibuat.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response, 201);
  },
);

boardInvitationRoutes.post(
  '/:boardId/invitations/:invitationId/revoke',
  requirePermission('board.invite_member', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateRevokeBoardInvitationRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const invitationId = c.req.param('invitationId');
    const meta = await loadBoardMeta(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, invitationId, action: 'revoke',
    });
    const guard = await beginIdempotentMutation<{ invitation: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.invitation.revoke',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const invitation = await revokeBoardInvitation({
      db: c.env.DB,
      workspaceId: meta.workspace_id,
      boardId,
      invitationId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { invitation, message: 'Undangan papan berhasil dicabut.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// Standalone accept endpoint.
export const boardInvitationAcceptRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardInvitationAcceptRoutes.use('*', requireFirebaseAuth());

boardInvitationAcceptRoutes.post('/board/:invitationId/accept', async (c) => {
  const subject = await loadPermissionSubject(c);
  const firebaseUser = c.get('firebaseUser');
  if (!firebaseUser) throw Errors.unauthorized();
  const input = validateAcceptBoardInvitationRequest(await parseRequestJson(c));
  const invitationId = c.req.param('invitationId');

  const requestHash = await hashRequestPayload({ invitationId, action: 'board_accept' });
  const guard = await beginIdempotentMutation<{
    invitation: unknown; board_membership: unknown;
  }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'board.invitation.accept',
    requestHash,
  });
  if (guard.kind === 'replay') return success(c, guard.response);

  const result = await acceptBoardInvitation({
    db: c.env.DB,
    invitationId,
    userId: subject.user_id,
    userEmail: subject.email,
    actorName: firebaseUser.displayName ?? null,
  });
  const response = {
    invitation: result.invitation,
    board_membership: result.board_membership,
    workspace_membership_created: result.workspace_membership_created,
    workspace_id: result.workspace_id,
    message: 'Undangan papan berhasil diterima.',
  };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response);
});
