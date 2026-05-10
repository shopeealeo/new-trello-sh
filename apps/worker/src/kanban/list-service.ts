// apps/worker/src/kanban/list-service.ts
//
// CRUD + lifecycle untuk list papan. Setiap mutation tulis activity_logs +
// realtime_outbox di dalam satu `db.batch([...])` sesuai steering.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { all, batch, one } from '../db/d1.js';
import { ApiError, Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';
import {
  generatePositionAfter,
  getLastListPosition,
} from './position-service.js';

export interface ListRowView {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  position: string;
  color: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  deleted_at: number | null;
  server_revision: number;
}

interface BoardMeta {
  id: string;
  workspace_id: string;
}

async function loadBoardMeta(db: D1Database, boardId: string): Promise<BoardMeta> {
  const row = await one<BoardMeta & { deleted_at: number | null }>(
    db
      .prepare('SELECT id, workspace_id, deleted_at FROM boards WHERE id = ?')
      .bind(boardId),
  );
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return { id: row.id, workspace_id: row.workspace_id };
}

async function loadListRow(db: D1Database, listId: string): Promise<ListRowView> {
  const row = await one<ListRowView>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, name, position, color,
                created_by, created_at, updated_at,
                archived_at, deleted_at, server_revision
           FROM lists WHERE id = ?`,
      )
      .bind(listId),
  );
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Daftar tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return row;
}

// ---------------------------------------------------------------------------
// List queries
// ---------------------------------------------------------------------------

export async function listListsForBoard(
  db: D1Database,
  boardId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<ListRowView[]> {
  return all<ListRowView>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, name, position, color,
                created_by, created_at, updated_at,
                archived_at, deleted_at, server_revision
           FROM lists
          WHERE board_id = ?
            AND deleted_at IS NULL
            AND (? = 1 OR archived_at IS NULL)
          ORDER BY position ASC`,
      )
      .bind(boardId, opts.includeArchived ? 1 : 0),
  );
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateListParams {
  db: D1Database;
  boardId: string;
  userId: string;
  actorName: string | null;
  input: { id: string; name: string; position: string | null };
}

export async function createList(params: CreateListParams): Promise<ListRowView> {
  const { db, boardId, userId, actorName, input } = params;
  const meta = await loadBoardMeta(db, boardId);

  const existing = await one<{ id: string }>(
    db.prepare('SELECT id FROM lists WHERE id = ?').bind(input.id),
  );
  if (existing) throw Errors.conflict('Daftar dengan ID tersebut sudah ada.');

  const position = input.position
    ? input.position
    : generatePositionAfter(await getLastListPosition(db, boardId));
  const now = nowMillis();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO lists (
           id, workspace_id, board_id, name, position,
           created_by, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(input.id, meta.workspace_id, boardId, input.name, position, userId, now, now),
    buildActivityLogInsert(db, {
      workspace_id: meta.workspace_id,
      board_id: boardId,
      entity_type: 'list',
      entity_id: input.id,
      actor_id: userId,
      action_type: 'list.created',
      category: 'structure_changes',
      summary: `${actorName ?? 'Pengguna'} membuat daftar ${input.name}.`,
      after_json: JSON.stringify({ name: input.name, position }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${meta.workspace_id}/b/${boardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: meta.workspace_id,
      board_id: boardId,
      entity_type: 'list',
      entity_id: input.id,
      action: 'created',
      payload: { workspace_id: meta.workspace_id, board_id: boardId, list_id: input.id },
      after: { id: input.id, name: input.name, position },
      actor_id: userId,
      actor_name: actorName,
      server_revision: 1,
    }),
  ];

  await batch(db, stmts);
  return loadListRow(db, input.id);
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export interface UpdateListParams {
  db: D1Database;
  listId: string;
  userId: string;
  actorName: string | null;
  input: { name?: string; color?: string | null; expected_revision: number };
}

export async function updateList(params: UpdateListParams): Promise<ListRowView> {
  const { db, listId, userId, actorName, input } = params;
  const before = await loadListRow(db, listId);

  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Daftar sudah diperbarui oleh pengguna lain.',
    );
  }

  const nextName = input.name ?? before.name;
  const nextColor = input.color !== undefined ? input.color : before.color;
  const nameChanged = nextName !== before.name;
  const colorChanged = nextColor !== before.color;
  if (!nameChanged && !colorChanged) {
    throw Errors.validation('Tidak ada perubahan yang dikirim.');
  }
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE lists
            SET name = ?, color = ?, updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(nextName, nextColor, now, nextRevision, listId, before.server_revision),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      actor_id: userId,
      action_type: 'list.updated',
      category: 'edits',
      summary: `${actorName ?? 'Pengguna'} memperbarui daftar ${nextName}.`,
      before_json: JSON.stringify({ name: before.name, color: before.color }),
      after_json: JSON.stringify({ name: nextName, color: nextColor }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      action: 'updated',
      payload: { board_id: before.board_id, list_id: listId },
      before: { name: before.name, color: before.color },
      after: { name: nextName, color: nextColor },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  return loadListRow(db, listId);
}

// ---------------------------------------------------------------------------
// Move (same board only in MVP)
// ---------------------------------------------------------------------------

export interface MoveListParams {
  db: D1Database;
  listId: string;
  userId: string;
  actorName: string | null;
  input: {
    position: string;
    target_board_id: string | null;
    expected_revision: number;
  };
}

export async function moveList(params: MoveListParams): Promise<ListRowView> {
  const { db, listId, userId, actorName, input } = params;
  const before = await loadListRow(db, listId);

  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Daftar sudah diperbarui oleh pengguna lain.',
    );
  }
  if (input.target_board_id && input.target_board_id !== before.board_id) {
    throw Errors.validation(
      'Memindahkan daftar ke papan lain belum tersedia.',
      { target_board_id: input.target_board_id },
    );
  }

  if (input.position === before.position) {
    // No-op mutation masih hitung sebagai revision bump? Perlakukan sebagai
    // validasi agar client tidak membuang revision tanpa efek.
    throw Errors.validation('Posisi daftar tidak berubah.');
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE lists
            SET position = ?, updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(input.position, now, nextRevision, listId, before.server_revision),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      actor_id: userId,
      action_type: 'list.moved',
      category: 'movement',
      summary: `${actorName ?? 'Pengguna'} memindahkan daftar ${before.name}.`,
      before_json: JSON.stringify({ position: before.position }),
      after_json: JSON.stringify({ position: input.position }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      action: 'moved',
      payload: {
        board_id: before.board_id,
        list_id: listId,
        from_position: before.position,
        to_position: input.position,
      },
      before: { position: before.position },
      after: { position: input.position },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  return loadListRow(db, listId);
}

// ---------------------------------------------------------------------------
// Lifecycle (archive / restore / soft-delete)
// ---------------------------------------------------------------------------

interface ListLifecycleParams {
  db: D1Database;
  listId: string;
  userId: string;
  actorName: string | null;
  expectedRevision: number;
}

async function applyListLifecycle(
  params: ListLifecycleParams,
  fields: { archived_at: number | null; deleted_at: number | null },
  action: 'archived' | 'restored' | 'deleted',
  summaryLabel: string,
  category: 'structure_changes' | 'deletions',
): Promise<ListRowView> {
  const { db, listId, userId, actorName, expectedRevision } = params;
  const before = await loadListRow(db, listId);
  if (before.server_revision !== expectedRevision) {
    throw new ApiError(409, 'CONFLICT', 'Daftar sudah diperbarui oleh pengguna lain.');
  }
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE lists
            SET archived_at = ?, archived_by = ?,
                deleted_at = ?, deleted_by = ?,
                updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        fields.archived_at,
        fields.archived_at !== null ? userId : null,
        fields.deleted_at,
        fields.deleted_at !== null ? userId : null,
        now, nextRevision, listId, before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      actor_id: userId,
      action_type: `list.${action}`,
      category,
      summary: `${actorName ?? 'Pengguna'} ${summaryLabel} daftar ${before.name}.`,
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${before.board_id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'list',
      entity_id: listId,
      action,
      payload: { board_id: before.board_id, list_id: listId },
      after: {
        archived_at: fields.archived_at,
        deleted_at: fields.deleted_at,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  // Saat soft delete, loadListRow akan tolak; kembalikan snapshot before
  // dengan field lifecycle diperbarui.
  if (action === 'deleted') {
    return {
      ...before,
      archived_at: fields.archived_at,
      deleted_at: fields.deleted_at,
      server_revision: nextRevision,
      updated_at: now,
    };
  }
  return loadListRow(db, listId);
}

export async function archiveList(params: ListLifecycleParams): Promise<ListRowView> {
  return applyListLifecycle(
    params,
    { archived_at: nowMillis(), deleted_at: null },
    'archived',
    'mengarsipkan',
    'structure_changes',
  );
}

export async function restoreList(params: ListLifecycleParams): Promise<ListRowView> {
  return applyListLifecycle(
    params,
    { archived_at: null, deleted_at: null },
    'restored',
    'memulihkan',
    'structure_changes',
  );
}

export async function softDeleteList(params: ListLifecycleParams): Promise<ListRowView> {
  return applyListLifecycle(
    params,
    { archived_at: null, deleted_at: nowMillis() },
    'deleted',
    'menghapus',
    'deletions',
  );
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export interface ListPreferenceView {
  list_id: string;
  user_id: string;
  is_collapsed: boolean;
}

export async function upsertListPreference(params: {
  db: D1Database;
  listId: string;
  userId: string;
  is_collapsed: boolean;
}): Promise<ListPreferenceView> {
  const { db, listId, userId, is_collapsed } = params;
  const now = nowMillis();
  const existing = await one<{ id: string }>(
    db
      .prepare('SELECT id FROM user_list_preferences WHERE user_id = ? AND list_id = ?')
      .bind(userId, listId),
  );
  if (existing) {
    await batch(db, [
      db
        .prepare(
          `UPDATE user_list_preferences
              SET is_collapsed = ?, updated_at = ?
            WHERE id = ?`,
        )
        .bind(is_collapsed ? 1 : 0, now, existing.id),
    ]);
  } else {
    await batch(db, [
      db
        .prepare(
          `INSERT INTO user_list_preferences (
             id, user_id, list_id, is_collapsed, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), userId, listId, is_collapsed ? 1 : 0, now, now),
    ]);
  }
  return { list_id: listId, user_id: userId, is_collapsed };
}
