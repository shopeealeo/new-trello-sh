// apps/worker/src/routes/board-permissions.ts

import { Hono } from 'hono';
import {
  isBoardApplicablePermission,
  validateBoardPermissionOverrideRequest,
  validateDeleteBoardPermissionOverrideRequest,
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
  getBoardUserPermissions,
  revokeBoardPermissionOverride,
  upsertBoardPermissionOverride,
} from '../boards/board-permission-service.js';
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

export const boardPermissionRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardPermissionRoutes.use('*', requireFirebaseAuth());

boardPermissionRoutes.get(
  '/:boardId/permissions/:userId',
  requirePermission('board.manage_roles', (c) => ({
    board_id: c.req.param('boardId'),
  })),
  async (c) => {
    const result = await getBoardUserPermissions(
      c.env.DB,
      c.req.param('boardId'),
      c.req.param('userId'),
    );
    return success(c, result);
  },
);

boardPermissionRoutes.put(
  '/:boardId/permissions/:userId/:permissionKey',
  requirePermission('board.manage_roles', (c) => ({
    board_id: c.req.param('boardId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardPermissionOverrideRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const targetUserId = c.req.param('userId');
    const permissionKey = c.req.param('permissionKey');

    if (!isBoardApplicablePermission(permissionKey)) {
      throw Errors.validation('Izin tidak valid untuk konteks papan.', {
        permission_key: permissionKey,
      });
    }
    const workspaceId = await loadWorkspaceIdForBoard(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, targetUserId, permissionKey, effect: input.effect,
      reason: input.reason,
    });
    const guard = await beginIdempotentMutation<{ override: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.permission.upsert',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const override = await upsertBoardPermissionOverride({
      db: c.env.DB,
      boardId,
      workspaceId,
      targetUserId,
      permissionKey,
      effect: input.effect,
      reason: input.reason,
      actorUserId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { override };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardPermissionRoutes.delete(
  '/:boardId/permissions/:userId/:permissionKey',
  requirePermission('board.manage_roles', (c) => ({
    board_id: c.req.param('boardId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateDeleteBoardPermissionOverrideRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const targetUserId = c.req.param('userId');
    const permissionKey = c.req.param('permissionKey');

    if (!isBoardApplicablePermission(permissionKey)) {
      throw Errors.validation('Izin tidak valid untuk konteks papan.', {
        permission_key: permissionKey,
      });
    }
    const workspaceId = await loadWorkspaceIdForBoard(c, boardId);

    const requestHash = await hashRequestPayload({
      boardId, targetUserId, permissionKey, action: 'revoke',
    });
    const guard = await beginIdempotentMutation<{ message: string }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.permission.revoke',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    await revokeBoardPermissionOverride({
      db: c.env.DB,
      boardId,
      workspaceId,
      targetUserId,
      permissionKey,
      actorUserId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
    });
    const response = { message: 'Override izin berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
