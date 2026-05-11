// apps/worker/src/boards/board-service.ts

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { AccessScope, BoardRole, BoardVisibility, WorkspaceRole } from '@new-trello/shared';
import { all, batch, one } from '../db/d1.js';
import { ApiError, Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { ensureUniqueBoardSlug, slugifyBoardName } from './board-slug.js';

export interface BoardSummary {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: BoardVisibility;
  position: string;
  board_role: BoardRole | null;
  member_status: 'active' | 'suspended' | 'removed' | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  list_count: number;
  card_count: number;
  member_count: number;
}

export interface BoardDetail extends BoardSummary {
  created_by: string;
  deleted_at: number | null;
  server_revision: number;
  background_type: BoardBackgroundType | null;
  background_value: string | null;
}

function baseSummaryColumns(): string {
  return `b.id, b.workspace_id, b.name, b.slug, b.description, b.visibility,
          b.position, b.created_at, b.updated_at, b.archived_at,
          bm.role AS board_role, bm.status AS member_status`;
}

async function computeBoardCounts(db: D1Database, boardId: string): Promise<{
  list_count: number; card_count: number; member_count: number;
}> {
  const [lc, cc, mc] = await Promise.all([
    one<{ c: number }>(
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM lists
            WHERE board_id = ? AND deleted_at IS NULL`,
        )
        .bind(boardId),
    ),
    one<{ c: number }>(
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM cards
            WHERE board_id = ? AND deleted_at IS NULL`,
        )
        .bind(boardId),
    ),
    one<{ c: number }>(
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM board_members
            WHERE board_id = ? AND status = 'active'`,
        )
        .bind(boardId),
    ),
  ]);
  return {
    list_count: lc?.c ?? 0,
    card_count: cc?.c ?? 0,
    member_count: mc?.c ?? 0,
  };
}

/**
 * Visibility filter mirrors apps/worker/src/auth/visibility-service.ts:
 *   - explicit board_members always visible
 *   - owner/admin with full_workspace see everything
 *   - member full_workspace sees only visibility='workspace'
 *   - assigned_boards_only sees only board_members rows
 */
export async function listBoardsForWorkspace(
  db: D1Database,
  userId: string,
  workspaceId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<BoardSummary[]> {
  const rows = await all<{
    id: string; workspace_id: string; name: string; slug: string;
    description: string | null; visibility: BoardVisibility; position: string;
    board_role: BoardRole | null; member_status: 'active' | 'suspended' | 'removed' | null;
    created_at: number; updated_at: number; archived_at: number | null;
    workspace_role: WorkspaceRole | null; workspace_access_scope: AccessScope | null;
  }>(
    db
      .prepare(
        `SELECT ${baseSummaryColumns()},
                wm.role AS workspace_role, wm.access_scope AS workspace_access_scope
           FROM boards b
           LEFT JOIN workspace_members wm
             ON wm.workspace_id = b.workspace_id
            AND wm.user_id = ?
            AND wm.status = 'active'
           LEFT JOIN board_members bm
             ON bm.board_id = b.id
            AND bm.user_id = ?
            AND bm.status = 'active'
          WHERE b.workspace_id = ?
            AND b.deleted_at IS NULL
            AND (? = 1 OR b.archived_at IS NULL)
            AND (
              bm.id IS NOT NULL
              OR (
                wm.id IS NOT NULL
                AND wm.access_scope = 'full_workspace'
                AND wm.role IN ('owner','admin')
              )
              OR (
                wm.id IS NOT NULL
                AND wm.access_scope = 'full_workspace'
                AND b.visibility = 'workspace'
              )
            )
          ORDER BY b.position ASC`,
      )
      .bind(userId, userId, workspaceId, opts.includeArchived ? 1 : 0),
  );

  // Compute counts per row. For MVP this is fine (handful of boards per
  // workspace); Tahap 13/16 can denormalise if needed.
  const withCounts: BoardSummary[] = [];
  for (const r of rows) {
    const counts = await computeBoardCounts(db, r.id);
    withCounts.push({
      id: r.id,
      workspace_id: r.workspace_id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      visibility: r.visibility,
      position: r.position,
      board_role: r.board_role,
      member_status: r.member_status,
      created_at: r.created_at,
      updated_at: r.updated_at,
      archived_at: r.archived_at,
      ...counts,
    });
  }
  return withCounts;
}

export async function getBoardDetail(
  db: D1Database,
  userId: string,
  boardId: string,
): Promise<BoardDetail | null> {
  const row = await one<{
    id: string; workspace_id: string; name: string; slug: string;
    description: string | null; visibility: BoardVisibility; position: string;
    created_by: string; created_at: number; updated_at: number;
    archived_at: number | null; deleted_at: number | null;
    server_revision: number;
    background_type: BoardBackgroundType | null;
    background_value: string | null;
    board_role: BoardRole | null;
    member_status: 'active' | 'suspended' | 'removed' | null;
  }>(
    db
      .prepare(
        `SELECT b.id, b.workspace_id, b.name, b.slug, b.description,
                b.visibility, b.position, b.created_by, b.created_at,
                b.updated_at, b.archived_at, b.deleted_at, b.server_revision,
                b.background_type, b.background_value,
                bm.role AS board_role, bm.status AS member_status
           FROM boards b
           LEFT JOIN board_members bm
             ON bm.board_id = b.id
            AND bm.user_id = ?
            AND bm.status = 'active'
          WHERE b.id = ? AND b.deleted_at IS NULL`,
      )
      .bind(userId, boardId),
  );
  if (!row) return null;
  const counts = await computeBoardCounts(db, boardId);
  return { ...row, ...counts };
}

export interface CreateBoardParams {
  db: D1Database;
  workspaceId: string;
  userId: string;
  actorName: string | null;
  input: {
    id: string;
    name: string;
    description: string | null;
    visibility: BoardVisibility;
    position: string | null;
  };
}

export async function createBoard(params: CreateBoardParams): Promise<BoardDetail> {
  const { db, workspaceId, userId, actorName, input } = params;
  const now = nowMillis();

  const existing = await one<{ id: string }>(
    db.prepare('SELECT id FROM boards WHERE id = ?').bind(input.id),
  );
  if (existing) {
    throw Errors.conflict('Papan dengan ID tersebut sudah ada.');
  }

  const slug = await ensureUniqueBoardSlug(
    db,
    workspaceId,
    slugifyBoardName(input.name),
  );

  const position =
    input.position && input.position.trim().length > 0
      ? input.position
      : (await nextBoardPosition(db, workspaceId));
  const membershipId = createId();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO boards (
           id, workspace_id, name, slug, description,
           visibility, position,
           created_by, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(
        input.id, workspaceId, input.name, slug, input.description,
        input.visibility, position, userId, now, now,
      ),
    db
      .prepare(
        `INSERT INTO board_members (
           id, board_id, user_id, role, permissions_json,
           status, joined_at, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, 'board_admin', NULL, 'active', ?, ?, ?, 1)`,
      )
      .bind(membershipId, input.id, userId, now, now, now),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: input.id,
      entity_type: 'board',
      entity_id: input.id,
      actor_id: userId,
      action_type: 'board.created',
      category: 'structure_changes',
      summary: `${actorName ?? 'Pengguna'} membuat papan ${input.name}.`,
      after_json: JSON.stringify({
        name: input.name, slug, visibility: input.visibility,
      }),
      visibility_scope: 'workspace_members',
      deep_link_uri: `/w/${workspaceId}/b/${input.id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: input.id,
      entity_type: 'board',
      entity_id: input.id,
      action: 'created',
      payload: {
        workspace_id: workspaceId,
        board_id: input.id,
        name: input.name,
        visibility: input.visibility,
        created_by: userId,
      },
      after: {
        id: input.id,
        name: input.name,
        slug,
        visibility: input.visibility,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: 1,
    }),
  ];

  await batch(db, stmts);
  const detail = await getBoardDetail(db, userId, input.id);
  if (!detail) throw Errors.internal('board.create.post_read_failed');
  return detail;
}

async function nextBoardPosition(db: D1Database, workspaceId: string): Promise<string> {
  // Simple monotonic lexorank-ish: last position + 'z'. For MVP sufficient;
  // Tahap 11 will replace with proper fractional indexing utilities in shared.
  const row = await one<{ position: string }>(
    db
      .prepare(
        `SELECT position FROM boards
          WHERE workspace_id = ? AND deleted_at IS NULL
          ORDER BY position DESC LIMIT 1`,
      )
      .bind(workspaceId),
  );
  if (!row) return 'm';
  return `${row.position}z`;
}

export type BoardBackgroundType = 'color' | 'gradient' | 'image';

export interface UpdateBoardParams {
  db: D1Database;
  boardId: string;
  userId: string;
  actorName: string | null;
  input: {
    name?: string;
    description?: string | null;
    visibility?: BoardVisibility;
    background_type?: BoardBackgroundType | null;
    background_value?: string | null;
    expected_revision: number;
  };
}

export async function updateBoard(params: UpdateBoardParams): Promise<BoardDetail> {
  const { db, boardId, userId, actorName, input } = params;
  const before = await one<{
    id: string; workspace_id: string; name: string; description: string | null;
    visibility: BoardVisibility; server_revision: number;
    background_type: BoardBackgroundType | null;
    background_value: string | null;
  }>(
    db
      .prepare(
        `SELECT id, workspace_id, name, description, visibility, server_revision,
                background_type, background_value
           FROM boards WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(boardId),
  );
  if (!before) {
    throw new ApiError(
      404, 'FORBIDDEN',
      'Papan tidak ditemukan atau Anda tidak memiliki akses.',
    );
  }
  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409, 'CONFLICT',
      'Papan sudah diperbarui oleh pengguna lain.',
    );
  }

  const nextName = input.name ?? before.name;
  const nextDesc = input.description === undefined ? before.description : input.description;
  const nextVis = input.visibility ?? before.visibility;
  const nextBgType = input.background_type === undefined
    ? before.background_type
    : input.background_type;
  const nextBgValue = input.background_value === undefined
    ? before.background_value
    : input.background_value;
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  const changed: Record<string, { before: unknown; after: unknown }> = {};
  if (input.name !== undefined && input.name !== before.name) {
    changed.name = { before: before.name, after: nextName };
  }
  if (input.description !== undefined && input.description !== before.description) {
    changed.description = { before: before.description, after: nextDesc };
  }
  if (input.visibility !== undefined && input.visibility !== before.visibility) {
    changed.visibility = { before: before.visibility, after: nextVis };
  }
  if (input.background_type !== undefined && input.background_type !== before.background_type) {
    changed.background_type = { before: before.background_type, after: nextBgType };
  }
  if (input.background_value !== undefined && input.background_value !== before.background_value) {
    changed.background_value = { before: before.background_value, after: nextBgValue };
  }

  await batch(db, [
    db
      .prepare(
        `UPDATE boards
            SET name = ?, description = ?, visibility = ?,
                background_type = ?, background_value = ?,
                updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(nextName, nextDesc, nextVis, nextBgType, nextBgValue, now, nextRevision, boardId, before.server_revision),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: boardId,
      entity_type: 'board',
      entity_id: boardId,
      actor_id: userId,
      action_type: 'board.updated',
      category: 'edits',
      summary: `${actorName ?? 'Pengguna'} memperbarui papan ${before.name}.`,
      before_json: JSON.stringify(Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before]))),
      after_json: JSON.stringify(Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after]))),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${boardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: boardId,
      entity_type: 'board',
      entity_id: boardId,
      action: 'updated',
      payload: { workspace_id: before.workspace_id, board_id: boardId },
      before: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before])),
      after: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after])),
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  const detail = await getBoardDetail(db, userId, boardId);
  if (!detail) throw Errors.internal('board.update.post_read_failed');
  return detail;
}

interface LifecycleParams {
  db: D1Database;
  boardId: string;
  userId: string;
  actorName: string | null;
  expectedRevision: number;
}

async function touchBoardLifecycle(
  params: LifecycleParams,
  fields: { archived_at: number | null; deleted_at: number | null },
  action: 'archived' | 'restored' | 'deleted',
  summaryLabel: string,
  category: 'structure_changes' | 'deletions',
): Promise<BoardDetail | { id: string; archived_at: number | null; deleted_at: number | null; server_revision: number; workspace_id: string; name: string }> {
  const { db, boardId, userId, actorName, expectedRevision } = params;
  const before = await one<{ id: string; workspace_id: string; name: string; server_revision: number }>(
    db
      .prepare(
        `SELECT id, workspace_id, name, server_revision
           FROM boards WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(boardId),
  );
  if (!before) {
    throw new ApiError(404, 'FORBIDDEN', 'Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }
  if (before.server_revision !== expectedRevision) {
    throw new ApiError(409, 'CONFLICT', 'Papan sudah diperbarui oleh pengguna lain.');
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE boards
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
        now, nextRevision, boardId, before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: boardId,
      entity_type: 'board',
      entity_id: boardId,
      actor_id: userId,
      action_type: `board.${action}`,
      category,
      summary: `${actorName ?? 'Pengguna'} ${summaryLabel} papan ${before.name}.`,
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${before.workspace_id}/b/${boardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: boardId,
      entity_type: 'board',
      entity_id: boardId,
      action,
      payload: { workspace_id: before.workspace_id, board_id: boardId },
      after: {
        archived_at: fields.archived_at,
        deleted_at: fields.deleted_at,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  const detail = await getBoardDetail(db, userId, boardId);
  if (detail) return detail;
  return {
    id: boardId,
    workspace_id: before.workspace_id,
    name: before.name,
    archived_at: fields.archived_at,
    deleted_at: fields.deleted_at,
    server_revision: nextRevision,
  };
}

export async function archiveBoard(params: LifecycleParams) {
  return touchBoardLifecycle(
    params,
    { archived_at: nowMillis(), deleted_at: null },
    'archived',
    'mengarsipkan',
    'structure_changes',
  );
}

export async function restoreBoard(params: LifecycleParams) {
  return touchBoardLifecycle(
    params,
    { archived_at: null, deleted_at: null },
    'restored',
    'memulihkan',
    'structure_changes',
  );
}

export async function softDeleteBoard(params: LifecycleParams) {
  return touchBoardLifecycle(
    params,
    { archived_at: null, deleted_at: nowMillis() },
    'deleted',
    'menghapus',
    'deletions',
  );
}
