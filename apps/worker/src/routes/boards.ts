// apps/worker/src/routes/boards.ts
//
// Board CRUD + lifecycle. Board listing for a workspace lives under
// /workspaces/:workspaceId/boards while detail/mutation lives under /boards/:id
// because board_id is globally unique.

import { Hono } from 'hono';
import {
  validateBoardLifecycleInput,
  validateCreateBoardRequest,
  validateUpdateBoardRequest,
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
  archiveBoard,
  createBoard,
  getBoardDetail,
  listBoardsForWorkspace,
  restoreBoard,
  softDeleteBoard,
  updateBoard,
} from '../boards/board-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../boards/board-idempotency.js';

export const workspaceScopedBoardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
workspaceScopedBoardRoutes.use('*', requireFirebaseAuth());

// GET /workspaces/:workspaceId/boards
workspaceScopedBoardRoutes.get(
  '/:workspaceId/boards',
  requirePermission('workspace.view', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const includeArchived = c.req.query('include_archived') === 'true';
    const boards = await listBoardsForWorkspace(
      c.env.DB, subject.user_id, c.req.param('workspaceId'),
      { includeArchived },
    );
    return success(c, { boards });
  },
);

// POST /workspaces/:workspaceId/boards
workspaceScopedBoardRoutes.post(
  '/:workspaceId/boards',
  requirePermission('workspace.create_board', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateBoardRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      workspaceId, id: input.id, name: input.name,
      description: input.description, visibility: input.visibility,
      position: input.position,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await createBoard({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        position: input.position,
      },
    });
    const response = { board };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response, 201);
  },
);

// --- /boards/:boardId routes ----------------------------------------------

export const boardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardRoutes.use('*', requireFirebaseAuth());

boardRoutes.get(
  '/:boardId',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const board = await getBoardDetail(c.env.DB, subject.user_id, c.req.param('boardId'));
    if (!board) {
      throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
    }
    return success(c, { board });
  },
);

boardRoutes.patch(
  '/:boardId',
  requirePermission('board.update', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateBoardRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');

    const requestHash = await hashRequestPayload({
      boardId,
      name: input.name ?? null,
      description: input.description ?? null,
      visibility: input.visibility ?? null,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const updateInput: {
      name?: string;
      description?: string | null;
      visibility?: 'workspace' | 'private' | 'assigned_only';
      expected_revision: number;
    } = { expected_revision: input.expected_revision };
    if (input.name !== undefined) updateInput.name = input.name;
    if (input.description !== undefined) updateInput.description = input.description;
    if (input.visibility !== undefined) updateInput.visibility = input.visibility;

    const board = await updateBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: updateInput,
    });
    const response = { board };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.post(
  '/:boardId/archive',
  requirePermission('board.archive', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'archive', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.archive',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await archiveBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil diarsipkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.post(
  '/:boardId/restore',
  requirePermission('board.restore', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'restore', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.restore',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await restoreBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil dipulihkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.delete(
  '/:boardId',
  requirePermission('board.delete', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'delete', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.delete',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await softDeleteBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
