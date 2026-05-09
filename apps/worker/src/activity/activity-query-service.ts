// apps/worker/src/activity/activity-query-service.ts
//
// Query activity log dari D1 dengan filter + cursor pagination. Semua kondisi
// dinamis menempel ke `WHERE` lewat placeholder `?` (bind), tidak pernah
// interpolasi string.

import type { D1Database } from '@cloudflare/workers-types';
import type {
  ActivityCategory,
} from '@new-trello/shared';
import { all, one } from '../db/d1.js';
import {
  allowedCategories,
  allowedVisibilityScopes,
  type ActivityViewerContext,
} from './activity-visibility-service.js';
import {
  toActivityLogItem,
  type ActivityLogItem,
  type RawActivityRow,
} from './activity-format-service.js';

export interface ActivityQueryFilters {
  category: ActivityCategory | null;
  entity_type: string | null;
  entity_id: string | null;
  actor_id: string | null;
  q: string | null;
  from: number | null;
  to: number | null;
  limit: number;
  cursor: string | null;
}

export interface ActivityQueryResult {
  items: ActivityLogItem[];
  next_cursor: string | null;
}

function encodeCursor(row: { created_at: number; id: string }): string {
  return btoa(`${row.created_at}:${row.id}`);
}

function decodeCursor(cursor: string): { created_at: number; id: string } | null {
  try {
    const decoded = atob(cursor);
    const idx = decoded.indexOf(':');
    if (idx <= 0) return null;
    const created_at = Number.parseInt(decoded.slice(0, idx), 10);
    const id = decoded.slice(idx + 1);
    if (!Number.isFinite(created_at) || !id) return null;
    return { created_at, id };
  } catch {
    return null;
  }
}

interface BuildClauseResult {
  where: string;
  params: unknown[];
}

function buildVisibilityClause(
  ctx: ActivityViewerContext,
): BuildClauseResult {
  const scopes = allowedVisibilityScopes(ctx);
  const categories = allowedCategories(ctx);
  const whereParts: string[] = [];
  const params: unknown[] = [];
  if (scopes.length > 0) {
    whereParts.push(
      `a.visibility_scope IN (${scopes.map(() => '?').join(',')})`,
    );
    params.push(...scopes);
  } else {
    // Tidak ada scope yang boleh dibaca → pastikan 0 baris.
    whereParts.push('1 = 0');
  }
  if (categories.length > 0) {
    whereParts.push(
      `a.category IN (${categories.map(() => '?').join(',')})`,
    );
    params.push(...categories);
  }
  return {
    where: whereParts.join(' AND '),
    params,
  };
}

function buildFilterClause(
  filters: ActivityQueryFilters,
): BuildClauseResult {
  const whereParts: string[] = [];
  const params: unknown[] = [];
  if (filters.category) {
    whereParts.push('a.category = ?');
    params.push(filters.category);
  }
  if (filters.entity_type) {
    whereParts.push('a.entity_type = ?');
    params.push(filters.entity_type);
  }
  if (filters.entity_id) {
    whereParts.push('a.entity_id = ?');
    params.push(filters.entity_id);
  }
  if (filters.actor_id) {
    whereParts.push('a.actor_id = ?');
    params.push(filters.actor_id);
  }
  if (filters.q) {
    whereParts.push('a.summary LIKE ?');
    // Escape % dan _ agar tidak dianggap wildcard user.
    const escaped = filters.q
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    params.push(`%${escaped}%`);
  }
  if (filters.from !== null) {
    whereParts.push('a.created_at >= ?');
    params.push(filters.from);
  }
  if (filters.to !== null) {
    whereParts.push('a.created_at <= ?');
    params.push(filters.to);
  }
  if (filters.cursor) {
    const decoded = decodeCursor(filters.cursor);
    if (decoded) {
      whereParts.push('(a.created_at < ? OR (a.created_at = ? AND a.id < ?))');
      params.push(decoded.created_at, decoded.created_at, decoded.id);
    }
  }
  return { where: whereParts.join(' AND '), params };
}

const BASE_SELECT = `
  SELECT a.id, a.workspace_id, a.board_id, a.entity_type, a.entity_id,
         a.actor_id, u.display_name AS actor_display_name,
         u.photo_url AS actor_photo_url,
         a.action_type, a.category, a.summary,
         a.before_json, a.after_json, a.metadata_json,
         a.visibility_scope, a.deep_link_uri, a.created_at
    FROM activity_logs a
    LEFT JOIN users u ON u.id = a.actor_id
`;

export interface QueryParams {
  db: D1Database;
  scope:
    | { kind: 'workspace'; workspace_id: string }
    | { kind: 'board'; board_id: string }
    | { kind: 'card'; card_id: string; board_id: string };
  filters: ActivityQueryFilters;
  viewer: ActivityViewerContext;
}

async function resolveCardScopeEntities(
  db: D1Database,
  cardId: string,
): Promise<string[]> {
  // Comment activity logs memakai entity_type='comment' dengan entity_id =
  // comment.id, tapi dikaitkan ke card lewat card_id di D1. Untuk kesederhanaan,
  // kita ambil semua comment_id yang tidak terhapus pada card + include card
  // itu sendiri.
  const comments = await all<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM comments WHERE card_id = ? AND deleted_at IS NULL`,
      )
      .bind(cardId),
  );
  return comments.map((c) => c.id);
}

export async function queryActivity(
  params: QueryParams,
): Promise<ActivityQueryResult> {
  const { db, scope, filters, viewer } = params;
  const visibility = buildVisibilityClause(viewer);
  const filterClause = buildFilterClause(filters);

  const scopeParts: string[] = [];
  const scopeParams: unknown[] = [];
  if (scope.kind === 'workspace') {
    scopeParts.push('a.workspace_id = ?');
    scopeParams.push(scope.workspace_id);
  } else if (scope.kind === 'board') {
    scopeParts.push('a.board_id = ?');
    scopeParams.push(scope.board_id);
  } else if (scope.kind === 'card') {
    const commentIds = await resolveCardScopeEntities(db, scope.card_id);
    // Activity card: cards (card events) + comments (comment events) yang
    // dimiliki card tersebut.
    if (commentIds.length > 0) {
      const placeholders = commentIds.map(() => '?').join(',');
      scopeParts.push(
        `(
          (a.entity_type = 'card' AND a.entity_id = ?)
          OR (a.entity_type = 'comment' AND a.entity_id IN (${placeholders}))
        )`,
      );
      scopeParams.push(scope.card_id, ...commentIds);
    } else {
      scopeParts.push(`(a.entity_type = 'card' AND a.entity_id = ?)`);
      scopeParams.push(scope.card_id);
    }
    // Batasi ke board_id agar tidak bocor bila ada data rusak.
    scopeParts.push('a.board_id = ?');
    scopeParams.push(scope.board_id);
  }

  const whereParts = [...scopeParts];
  if (visibility.where) whereParts.push(visibility.where);
  if (filterClause.where) whereParts.push(filterClause.where);
  const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  const limitPlusOne = filters.limit + 1;
  const sql = `${BASE_SELECT}
    ${whereSql}
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ?`;

  const stmt = db.prepare(sql).bind(
    ...scopeParams,
    ...visibility.params,
    ...filterClause.params,
    limitPlusOne,
  );
  const rows = await all<RawActivityRow>(stmt);

  let next_cursor: string | null = null;
  let slice = rows;
  if (rows.length > filters.limit) {
    slice = rows.slice(0, filters.limit);
    const last = slice[slice.length - 1];
    if (last) next_cursor = encodeCursor(last);
  }

  const items = slice.map((row) => toActivityLogItem(row, viewer));
  return { items, next_cursor };
}

export { one };
