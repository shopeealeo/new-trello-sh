// apps/worker/src/routes/cards.ts

import { Hono } from 'hono';
import {
  validateCardLifecycleInput,
  validateCreateCardInput,
  validateMoveCardInput,
  validateUpdateCardInput,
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
  archiveCard,
  createCard,
  getCardDetail,
  listCardsForList,
  moveCard,
  restoreCard,
  softDeleteCard,
  updateCard,
  type CardRowView,
} from '../kanban/card-service.js';
import { findMatchingAutomations } from '../automations/automation-service.js';
import { executeAutomations } from '../automations/automation-executor.js';

// ---------------------------------------------------------------------------
// List-scoped card collection (/lists/:listId/cards)
// ---------------------------------------------------------------------------

export const listScopedCardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
listScopedCardRoutes.use('*', requireFirebaseAuth());

listScopedCardRoutes.get(
  '/:listId/cards',
  requirePermission('card.view', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const includeArchived = c.req.query('include_archived') === 'true';
    const cards = await listCardsForList(
      c.env.DB,
      c.req.param('listId'),
      { includeArchived },
    );
    return success(c, { cards });
  },
);

listScopedCardRoutes.post(
  '/:listId/cards',
  requirePermission('card.create', (c) => ({ list_id: c.req.param('listId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateCardInput(await parseRequestJson(c));
    const listId = c.req.param('listId');

    const requestHash = await hashRequestPayload({
      listId, id: input.id, title: input.title,
      description: input.description, position: input.position,
      priority: input.priority, due_at: input.due_at,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await createCard({
      db: c.env.DB,
      listId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        title: input.title,
        description: input.description,
        position: input.position,
        priority: input.priority,
        due_at: input.due_at,
      },
    });
    const response = { card };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);

    // Fire automation triggers (menggunakan waitUntil agar dijamin selesai)
    c.executionCtx.waitUntil((async () => {
      try {
        const matches = await findMatchingAutomations(c.env.DB, card.board_id, 'card.created_in_list', { list_id: card.list_id, actor_id: subject.user_id });
        if (matches.length > 0) {
          await executeAutomations(matches, {
            db: c.env.DB,
            cardId: card.id,
            cardTitle: card.title,
            cardRevision: card.server_revision,
            boardId: card.board_id,
            workspaceId: card.workspace_id,
            actorId: subject.user_id,
            actorName: firebaseUser?.displayName ?? null,
          });
        }
      } catch (e) { console.error('[automation] trigger error:', e); }
    })());

    return success(c, response, 201);
  },
);

// ---------------------------------------------------------------------------
// Card-scoped routes (/cards/:cardId)
// ---------------------------------------------------------------------------

export const cardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
cardRoutes.use('*', requireFirebaseAuth());

cardRoutes.get(
  '/:cardId',
  requirePermission('card.view', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const card = await getCardDetail(c.env.DB, c.req.param('cardId'));
    return success(c, { card });
  },
);

cardRoutes.patch(
  '/:cardId',
  requirePermission('card.update', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateCardInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');

    const requestHash = await hashRequestPayload({
      cardId,
      title: input.title ?? null,
      description: input.description ?? null,
      priority: input.priority ?? null,
      due_at: input.due_at ?? null,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await updateCard({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        expected_revision: input.expected_revision,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.due_at !== undefined ? { due_at: input.due_at } : {}),
        ...(input.cover_attachment_id !== undefined ? { cover_attachment_id: input.cover_attachment_id } : {}),
      },
    });
    const response = { card };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

cardRoutes.patch(
  '/:cardId/move',
  requirePermission('card.move', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateMoveCardInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');

    const requestHash = await hashRequestPayload({
      cardId, action: 'move',
      target_list_id: input.target_list_id,
      position: input.position,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.move',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await moveCard({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        target_list_id: input.target_list_id,
        position: input.position,
        expected_revision: input.expected_revision,
      },
    });
    const response = { card, message: 'Kartu berhasil dipindahkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);

    // Fire automation triggers (menggunakan waitUntil agar dijamin selesai)
    c.executionCtx.waitUntil((async () => {
      try {
        const matches = await findMatchingAutomations(c.env.DB, card.board_id, 'card.moved_to_list', { list_id: card.list_id, actor_id: subject.user_id });
        if (matches.length > 0) {
          await executeAutomations(matches, {
            db: c.env.DB,
            cardId: card.id,
            cardTitle: card.title,
            cardRevision: card.server_revision,
            boardId: card.board_id,
            workspaceId: card.workspace_id,
            actorId: subject.user_id,
            actorName: firebaseUser?.displayName ?? null,
          });
        }
      } catch (e) { console.error('[automation] trigger error:', e); }
    })());

    return success(c, response);
  },
);

cardRoutes.post(
  '/:cardId/archive',
  requirePermission('card.archive', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCardLifecycleInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');
    const requestHash = await hashRequestPayload({
      cardId, action: 'archive', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.archive',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await archiveCard({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { card, message: 'Kartu berhasil diarsipkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

cardRoutes.post(
  '/:cardId/restore',
  requirePermission('card.restore', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCardLifecycleInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');
    const requestHash = await hashRequestPayload({
      cardId, action: 'restore', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.restore',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await restoreCard({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { card, message: 'Kartu berhasil dipulihkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

cardRoutes.delete(
  '/:cardId',
  requirePermission('card.delete', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCardLifecycleInput(await parseRequestJson(c));
    const cardId = c.req.param('cardId');
    const requestHash = await hashRequestPayload({
      cardId, action: 'delete', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ card: CardRowView }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'card.delete',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const card = await softDeleteCard({
      db: c.env.DB,
      cardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { card, message: 'Kartu berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);
