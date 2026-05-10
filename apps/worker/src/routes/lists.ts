// apps/worker/src/routes/lists.ts

import { Hono } from 'hono';
import {
  validateCreateListInput,
  validateListLifecycleInput,
  validateListPreferenceInput,
  validateMoveListInput,
  validateUpdateListInput,
} from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { parseRequestJson } from '../utils/json.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../kanban/kanban-idempotency.js';
import {
  archiveList,
  createList,
  listListsForBoard,
  moveList,
  restoreList,
  softDeleteList,
  updateList,
  upsertListPreference,
  type ListRowView,
} from '../kanban/list-service.js';

// ---------------------------------------------------------------------------
// Board-scoped list collection (GET/POST /boards/:boardId/lists)
// ---------------------------------------------------------------------------

export const boardScopedListRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardScopedListRoutes.use('*', requireFirebaseAuth());

boardScopedListRoutes.get(
  '/:boardId/lists',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const includeArchived = c.req.query('include_archived') === 'true';
    const lists = await listListsForBoard(
      c.env.DB,
      c.req.param('boardId'),
      { includeArchived },
    );
    return success(c, { lists });
  },
);

boardScopedListRoutes.post(
  '/:boardId/lists',
  requirePermission('list.create', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateListInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');

    const requestHash = await hashRequestPayload({
      boardId, id: input.id, name: input.name, position: input.position,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await createList({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: { id: input.id, name: input.name, position: input.position },
    });
    const response = { list };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response, 201);
  },
);

// ---------------------------------------------------------------------------
// List-scoped routes (/lists/:listId)
// ---------------------------------------------------------------------------

export const listRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
listRoutes.use('*', requireFirebaseAuth());

listRoutes.patch(
  '/:listId',
  requirePermission('list.update', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateListInput(await parseRequestJson(c));
    const listId = c.req.param('listId');

    const requestHash = await hashRequestPayload({
      listId, name: input.name ?? null, color: input.color ?? null,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await updateList({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        expected_revision: input.expected_revision,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      },
    });
    const response = { list };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

listRoutes.patch(
  '/:listId/position',
  requirePermission('list.move', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateMoveListInput(await parseRequestJson(c));
    const listId = c.req.param('listId');

    const requestHash = await hashRequestPayload({
      listId, action: 'move',
      position: input.position, target_board_id: input.target_board_id,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.move',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await moveList({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        position: input.position,
        target_board_id: input.target_board_id,
        expected_revision: input.expected_revision,
      },
    });
    const response = { list, message: 'Daftar berhasil dipindahkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

listRoutes.post(
  '/:listId/archive',
  requirePermission('list.archive', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateListLifecycleInput(await parseRequestJson(c));
    const listId = c.req.param('listId');
    const requestHash = await hashRequestPayload({
      listId, action: 'archive', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.archive',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await archiveList({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { list, message: 'Daftar berhasil diarsipkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

listRoutes.post(
  '/:listId/restore',
  requirePermission('list.restore', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateListLifecycleInput(await parseRequestJson(c));
    const listId = c.req.param('listId');
    const requestHash = await hashRequestPayload({
      listId, action: 'restore', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.restore',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await restoreList({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { list, message: 'Daftar berhasil dipulihkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

listRoutes.delete(
  '/:listId',
  requirePermission('list.delete', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateListLifecycleInput(await parseRequestJson(c));
    const listId = c.req.param('listId');
    const requestHash = await hashRequestPayload({
      listId, action: 'delete', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ list: ListRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'list.delete',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const list = await softDeleteList({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { list, message: 'Daftar berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

listRoutes.patch(
  '/:listId/preferences',
  requirePermission('list.preference.update_own', (c) => ({
    list_id: c.req.param('listId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const input = validateListPreferenceInput(await parseRequestJson(c));
    const listId = c.req.param('listId');
    const preference = await upsertListPreference({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      is_collapsed: input.is_collapsed,
    });
    return success(c, { preference });
  },
);
