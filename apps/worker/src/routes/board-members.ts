// apps/worker/src/routes/board-members.ts

import { Hono } from 'hono';
import {
  validateRemoveBoardMemberRequest,
  validateUpdateBoardMemberRequest,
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
  listBoardMembers,
  removeBoardMember,
  updateBoardMember,
} from '../boards/board-member-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../boards/board-idempotency.js';

async function loadWorkspaceIdForBoard(
  c: import('hono').Context<{ Bindings: Env; Variables: PermissionVariables }>,
  boardId: string,
): Promise<string> {
  const row = await one<{ workspace_id: string }>(
    c.env.DB
      .prepare('SELECT workspace_id FROM boards WHERE id = ? AND deleted_at IS NULL')
      .bind(boardId),
  );
  if (!row) {
    throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return row.workspace_id;
}

export const boardMemberRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardMemberRoutes.use('*', requireFirebaseAuth());

boardMemberRoutes.get(
  '/:boardId/members',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const members = await listBoardMembers(c.env.DB, c.req.param('boardId'));
    return success(c, { members });
  },
);

boardMemberRoutes.patch(
  '/:boardId/members/:userId',
  requirePermission('board.manage_roles', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateBoardMemberRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const targetUserId = c.req.param('userId');
    const workspaceId = await loadWorkspaceIdForBoard(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, targetUserId, role: input.role,
      permissions_json: input.permissions_json,
    });
    const guard = await beginIdempotentMutation<{ member: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.member.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const member = await updateBoardMember({
      db: c.env.DB,
      boardId,
      workspaceId,
      targetUserId,
      actorUserId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      role: input.role,
      permissions_json: input.permissions_json,
    });
    const response = { member };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardMemberRoutes.delete(
  '/:boardId/members/:userId',
  requirePermission('board.manage_roles', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateRemoveBoardMemberRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const targetUserId = c.req.param('userId');
    const workspaceId = await loadWorkspaceIdForBoard(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, targetUserId, action: 'remove',
    });
    const guard = await beginIdempotentMutation<{ message: string }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.member.remove',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    await removeBoardMember({
      db: c.env.DB,
      boardId,
      workspaceId,
      targetUserId,
      actorUserId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { message: 'Anggota berhasil dihapus dari papan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
