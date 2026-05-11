// apps/worker/src/kanban/card-service.ts
//
// CRUD + lifecycle untuk card Kanban. Cross-board move belum didukung di
// MVP — error divalidasi dan diterjemahkan ke Bahasa Indonesia yang jelas.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { all, batch, one } from '../db/d1.js';
import { ApiError, Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';
import {
  generatePositionAfter,
  getLastCardPosition,
} from './position-service.js';

export interface CardRowView {
  id: string;
  workspace_id: string;
  board_id: string;
  list_id: string;
  title: string;
  description: string | null;
  position: string;
  status: 'active' | 'completed' | 'archived' | 'deleted';
  priority: 'low' | 'normal' | 'high' | 'urgent' | null;
  due_at: number | null;
  completed_at: number | null;
  cover_attachment_id: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_photo: string | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  deleted_at: number | null;
  server_revision: number;
}

async function loadCardRow(db: D1Database, cardId: string): Promise<CardRowView> {
  const row = await one<CardRowView>(
    db
      .prepare(
        `SELECT c.id, c.workspace_id, c.board_id, c.list_id, c.title, c.description,
                c.position, c.status, c.priority, c.due_at, c.completed_at, c.cover_attachment_id,
                c.created_by,
                u.display_name AS created_by_name,
                u.photo_url AS created_by_photo,
                c.created_at, c.updated_at, c.archived_at, c.deleted_at,
                c.server_revision
           FROM cards c
           LEFT JOIN users u ON u.id = c.created_by
          WHERE c.id = ?`,
      )
      .bind(cardId),
  );
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Kartu tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return row;
}

async function loadListMeta(
  db: D1Database,
  listId: string,
): Promise<{ id: string; board_id: string; workspace_id: string }> {
  const row = await one<{
    id: string; board_id: string; workspace_id: string; deleted_at: number | null;
  }>(
    db
      .prepare(
        `SELECT id, board_id, workspace_id, deleted_at
           FROM lists WHERE id = ?`,
      )
      .bind(listId),
  );
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Daftar tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return { id: row.id, board_id: row.board_id, workspace_id: row.workspace_id };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function listCardsForList(
  db: D1Database,
  listId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<CardRowView[]> {
  return all<CardRowView>(
    db
      .prepare(
        `SELECT c.id, c.workspace_id, c.board_id, c.list_id, c.title, c.description,
                c.position, c.status, c.priority, c.due_at, c.completed_at, c.cover_attachment_id,
                c.created_by,
                u.display_name AS created_by_name,
                u.photo_url AS created_by_photo,
                c.created_at, c.updated_at, c.archived_at, c.deleted_at,
                c.server_revision
           FROM cards c
           LEFT JOIN users u ON u.id = c.created_by
          WHERE c.list_id = ?
            AND c.deleted_at IS NULL
            AND (? = 1 OR c.archived_at IS NULL)
          ORDER BY c.position ASC`,
      )
      .bind(listId, opts.includeArchived ? 1 : 0),
  );
}

export async function listCardsForBoard(
  db: D1Database,
  boardId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<CardRowView[]> {
  return all<CardRowView>(
    db
      .prepare(
        `SELECT c.id, c.workspace_id, c.board_id, c.list_id, c.title, c.description,
                c.position, c.status, c.priority, c.due_at, c.completed_at, c.cover_attachment_id,
                c.created_by,
                u.display_name AS created_by_name,
                u.photo_url AS created_by_photo,
                c.created_at, c.updated_at, c.archived_at, c.deleted_at,
                c.server_revision
           FROM cards c
           LEFT JOIN users u ON u.id = c.created_by
          WHERE c.board_id = ?
            AND c.deleted_at IS NULL
            AND (? = 1 OR c.archived_at IS NULL)
          ORDER BY c.list_id, c.position ASC`,
      )
      .bind(boardId, opts.includeArchived ? 1 : 0),
  );
}

export async function getCardDetail(db: D1Database, cardId: string): Promise<CardRowView> {
  return loadCardRow(db, cardId);
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateCardParams {
  db: D1Database;
  listId: string;
  userId: string;
  actorName: string | null;
  input: {
    id: string;
    title: string;
    description: string | null;
    position: string | null;
    priority: 'low' | 'normal' | 'high' | 'urgent' | null;
    due_at: number | null;
  };
}

export async function createCard(params: CreateCardParams): Promise<CardRowView> {
  const { db, listId, userId, actorName, input } = params;
  const listMeta = await loadListMeta(db, listId);

  const existing = await one<{ id: string }>(
    db.prepare('SELECT id FROM cards WHERE id = ?').bind(input.id),
  );
  if (existing) throw Errors.conflict('Kartu dengan ID tersebut sudah ada.');

  const position = input.position
    ? input.position
    : generatePositionAfter(await getLastCardPosition(db, listId));
  const now = nowMillis();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO cards (
           id, workspace_id, board_id, list_id, title, description,
           position, status, priority, due_at,
           created_by, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 1)`,
      )
      .bind(
        input.id, listMeta.workspace_id, listMeta.board_id, listId,
        input.title, input.description, position,
        input.priority, input.due_at, userId, now, now,
      ),
    buildActivityLogInsert(db, {
      workspace_id: listMeta.workspace_id,
      board_id: listMeta.board_id,
      entity_type: 'card',
      entity_id: input.id,
      actor_id: userId,
      action_type: 'card.created',
      category: 'structure_changes',
      summary: `${actorName ?? 'Pengguna'} membuat kartu ${input.title}.`,
      after_json: JSON.stringify({
        title: input.title, list_id: listId, position,
      }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${listMeta.workspace_id}/b/${listMeta.board_id}?card=${input.id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: listMeta.workspace_id,
      board_id: listMeta.board_id,
      entity_type: 'card',
      entity_id: input.id,
      action: 'created',
      payload: {
        workspace_id: listMeta.workspace_id,
        board_id: listMeta.board_id,
        list_id: listId,
        card_id: input.id,
      },
      after: {
        id: input.id, title: input.title, list_id: listId, position,
        priority: input.priority, due_at: input.due_at,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: 1,
    }),
  ];

  await batch(db, stmts);
  return loadCardRow(db, input.id);
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export interface UpdateCardParams {
  db: D1Database;
  cardId: string;
  userId: string;
  actorName: string | null;
  input: {
    title?: string;
    description?: string | null;
    priority?: 'low' | 'normal' | 'high' | 'urgent' | null;
    due_at?: number | null;
    cover_attachment_id?: string | null;
    expected_revision: number;
  };
}

export async function updateCard(params: UpdateCardParams): Promise<CardRowView> {
  const { db, cardId, userId, actorName, input } = params;
  const before = await loadCardRow(db, cardId);
  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Kartu sudah diperbarui oleh pengguna lain.',
    );
  }

  const nextTitle = input.title ?? before.title;
  const nextDescription =
    input.description === undefined ? before.description : input.description;
  const nextPriority =
    input.priority === undefined ? before.priority : input.priority;
  const nextDueAt = input.due_at === undefined ? before.due_at : input.due_at;
  const nextCoverId =
    input.cover_attachment_id === undefined ? before.cover_attachment_id : input.cover_attachment_id;

  const changed: Record<string, { before: unknown; after: unknown }> = {};
  if (input.title !== undefined && input.title !== before.title) {
    changed.title = { before: before.title, after: nextTitle };
  }
  if (input.description !== undefined && input.description !== before.description) {
    changed.description = { before: before.description, after: nextDescription };
  }
  if (input.priority !== undefined && input.priority !== before.priority) {
    changed.priority = { before: before.priority, after: nextPriority };
  }
  if (input.due_at !== undefined && input.due_at !== before.due_at) {
    changed.due_at = { before: before.due_at, after: nextDueAt };
  }
  if (input.cover_attachment_id !== undefined && input.cover_attachment_id !== before.cover_attachment_id) {
    changed.cover_attachment_id = { before: before.cover_attachment_id, after: nextCoverId };
  }

  if (Object.keys(changed).length === 0) {
    throw Errors.validation('Tidak ada perubahan yang dikirim.');
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE cards
            SET title = ?, description = ?, priority = ?, due_at = ?,
                cover_attachment_id = ?,
                updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        nextTitle, nextDescription, nextPriority, nextDueAt,
        nextCoverId,
        now, nextRevision, cardId, before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      actor_id: userId,
      action_type: 'card.updated',
      category: 'edits',
      summary: `${actorName ?? 'Pengguna'} memperbarui kartu ${nextTitle}.`,
      before_json: JSON.stringify(
        Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before])),
      ),
      after_json: JSON.stringify(
        Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after])),
      ),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}?card=${cardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      action: 'updated',
      payload: { board_id: before.board_id, list_id: before.list_id, card_id: cardId },
      before: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before])),
      after: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after])),
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  return loadCardRow(db, cardId);
}

// ---------------------------------------------------------------------------
// Move
// ---------------------------------------------------------------------------

export interface MoveCardParams {
  db: D1Database;
  cardId: string;
  userId: string;
  actorName: string | null;
  input: {
    target_list_id: string;
    position: string;
    expected_revision: number;
    target_board_id?: string | null; // opsional — cross-board move
  };
}

export async function moveCard(params: MoveCardParams): Promise<CardRowView> {
  const { db, cardId, userId, actorName, input } = params;
  const before = await loadCardRow(db, cardId);
  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(409, 'CONFLICT', 'Kartu sudah diperbarui oleh pengguna lain.');
  }

  const targetList = await loadListMeta(db, input.target_list_id);

  // Cross-board move: target list boleh di board berbeda
  const isCrossBoard = targetList.board_id !== before.board_id;
  const newBoardId = targetList.board_id;
  const newWorkspaceId = targetList.workspace_id;

  if (
    !isCrossBoard &&
    before.list_id === input.target_list_id &&
    before.position === input.position
  ) {
    throw Errors.validation('Posisi kartu tidak berubah.');
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  const stmts = [
    db
      .prepare(
        `UPDATE cards
            SET list_id = ?, board_id = ?, workspace_id = ?,
                position = ?, updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        input.target_list_id, newBoardId, newWorkspaceId,
        input.position, now, nextRevision,
        cardId, before.server_revision,
      ),
    // Activity log di board asal
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      actor_id: userId,
      action_type: 'card.moved',
      category: 'movement',
      summary: `${actorName ?? 'Pengguna'} memindahkan kartu ${before.title}${isCrossBoard ? ' ke papan lain' : ''}.`,
      before_json: JSON.stringify({ list_id: before.list_id, board_id: before.board_id, position: before.position }),
      after_json: JSON.stringify({
        list_id: input.target_list_id,
        board_id: newBoardId,
        position: input.position,
      }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}?card=${cardId}`,
    }),
    // Realtime outbox — board asal (kartu hilang dari sini)
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      action: isCrossBoard ? 'deleted' : 'moved',
      payload: {
        board_id: before.board_id,
        card_id: cardId,
        from_list_id: before.list_id,
        to_list_id: input.target_list_id,
        to_board_id: newBoardId,
        from_position: before.position,
        to_position: input.position,
      },
      before: { list_id: before.list_id, position: before.position },
      after: isCrossBoard ? {} : {
        list_id: input.target_list_id,
        position: input.position,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ];

  // Jika cross-board: tambah activity log + realtime di board tujuan
  if (isCrossBoard) {
    stmts.push(
      buildActivityLogInsert(db, {
        workspace_id: newWorkspaceId,
        board_id: newBoardId,
        entity_type: 'card',
        entity_id: cardId,
        actor_id: userId,
        action_type: 'card.created',
        category: 'movement',
        summary: `${actorName ?? 'Pengguna'} memindahkan kartu ${before.title} dari papan lain.`,
        after_json: JSON.stringify({
          list_id: input.target_list_id,
          board_id: newBoardId,
          position: input.position,
        }),
        visibility_scope: 'board_members',
        deep_link_uri: `/w/${newWorkspaceId}/b/${newBoardId}?card=${cardId}`,
      }),
      buildRealtimeOutboxInsert(db, {
        workspace_id: newWorkspaceId,
        board_id: newBoardId,
        entity_type: 'card',
        entity_id: cardId,
        action: 'created',
        payload: {
          board_id: newBoardId,
          list_id: input.target_list_id,
          card_id: cardId,
          moved_from_board: before.board_id,
        },
        after: {
          id: cardId,
          title: before.title,
          list_id: input.target_list_id,
          board_id: newBoardId,
          position: input.position,
        },
        actor_id: userId,
        actor_name: actorName,
        server_revision: nextRevision,
      }),
    );
  }

  await batch(db, stmts);
  return loadCardRow(db, cardId);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

interface CardLifecycleParams {
  db: D1Database;
  cardId: string;
  userId: string;
  actorName: string | null;
  expectedRevision: number;
}

async function applyCardLifecycle(
  params: CardLifecycleParams,
  fields: {
    archived_at: number | null;
    deleted_at: number | null;
    status: 'active' | 'completed' | 'archived' | 'deleted';
  },
  action: 'archived' | 'restored' | 'deleted',
  summaryLabel: string,
  category: 'structure_changes' | 'deletions',
): Promise<CardRowView> {
  const { db, cardId, userId, actorName, expectedRevision } = params;
  const before = await loadCardRow(db, cardId);
  if (before.server_revision !== expectedRevision) {
    throw new ApiError(409, 'CONFLICT', 'Kartu sudah diperbarui oleh pengguna lain.');
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE cards
            SET archived_at = ?, archived_by = ?,
                deleted_at = ?, deleted_by = ?,
                status = ?, updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        fields.archived_at,
        fields.archived_at !== null ? userId : null,
        fields.deleted_at,
        fields.deleted_at !== null ? userId : null,
        fields.status,
        now, nextRevision, cardId, before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      actor_id: userId,
      action_type: `card.${action}`,
      category,
      summary: `${actorName ?? 'Pengguna'} ${summaryLabel} kartu ${before.title}.`,
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}?card=${cardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'card',
      entity_id: cardId,
      action,
      payload: { board_id: before.board_id, list_id: before.list_id, card_id: cardId },
      after: {
        archived_at: fields.archived_at,
        deleted_at: fields.deleted_at,
        status: fields.status,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  if (action === 'deleted') {
    return {
      ...before,
      archived_at: fields.archived_at,
      deleted_at: fields.deleted_at,
      status: fields.status,
      server_revision: nextRevision,
      updated_at: now,
    };
  }
  return loadCardRow(db, cardId);
}

export async function archiveCard(params: CardLifecycleParams): Promise<CardRowView> {
  return applyCardLifecycle(
    params,
    { archived_at: nowMillis(), deleted_at: null, status: 'archived' },
    'archived',
    'mengarsipkan',
    'structure_changes',
  );
}

export async function restoreCard(params: CardLifecycleParams): Promise<CardRowView> {
  return applyCardLifecycle(
    params,
    { archived_at: null, deleted_at: null, status: 'active' },
    'restored',
    'memulihkan',
    'structure_changes',
  );
}

export async function softDeleteCard(params: CardLifecycleParams): Promise<CardRowView> {
  return applyCardLifecycle(
    params,
    { archived_at: null, deleted_at: nowMillis(), status: 'deleted' },
    'deleted',
    'menghapus',
    'deletions',
  );
}
