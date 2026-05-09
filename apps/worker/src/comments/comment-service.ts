// apps/worker/src/comments/comment-service.ts
//
// CRUD komentar kartu text-only (Tahap 13). Mutation selalu menulis
// activity_logs + realtime_outbox dalam satu `db.batch([...])`.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { CommentVisibilityScope } from '@new-trello/shared';
import { all, batch, one } from '../db/d1.js';
import { ApiError, Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';

export interface CommentRowView {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  body: string;
  visibility_scope: CommentVisibilityScope;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
  author_display_name: string | null;
  author_photo_url: string | null;
}

async function loadCardMeta(
  db: D1Database,
  cardId: string,
): Promise<{ id: string; board_id: string; workspace_id: string; title: string }> {
  const row = await one<{
    id: string; board_id: string; workspace_id: string; title: string;
    deleted_at: number | null;
  }>(
    db
      .prepare(
        `SELECT id, board_id, workspace_id, title, deleted_at
           FROM cards WHERE id = ?`,
      )
      .bind(cardId),
  );
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Kartu tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return {
    id: row.id,
    board_id: row.board_id,
    workspace_id: row.workspace_id,
    title: row.title,
  };
}

async function loadCommentRow(
  db: D1Database,
  commentId: string,
): Promise<CommentRowView> {
  const row = await one<CommentRowView>(
    db
      .prepare(
        `SELECT c.id, c.workspace_id, c.board_id, c.card_id, c.body,
                c.visibility_scope, c.created_by, c.created_at, c.updated_at,
                c.deleted_at, c.deleted_by, c.server_revision,
                u.display_name AS author_display_name,
                u.photo_url   AS author_photo_url
           FROM comments c
           LEFT JOIN users u ON u.id = c.created_by
          WHERE c.id = ?`,
      )
      .bind(commentId),
  );
  if (!row) {
    throw Errors.forbidden('Komentar tidak ditemukan atau Anda tidak memiliki akses.');
  }
  return row;
}

// ---------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------

export async function listCardComments(params: {
  db: D1Database;
  cardId: string;
  canSeeInternal: boolean;
  canSeeExternalVisibleOnly: boolean;
}): Promise<CommentRowView[]> {
  const { db, cardId, canSeeInternal, canSeeExternalVisibleOnly } = params;
  const scopes: CommentVisibilityScope[] = canSeeExternalVisibleOnly
    ? ['external_visible']
    : canSeeInternal
      ? ['internal', 'board_members', 'external_visible']
      : ['board_members', 'external_visible'];

  const placeholders = scopes.map(() => '?').join(',');
  const rows = await all<CommentRowView>(
    db
      .prepare(
        `SELECT c.id, c.workspace_id, c.board_id, c.card_id, c.body,
                c.visibility_scope, c.created_by, c.created_at, c.updated_at,
                c.deleted_at, c.deleted_by, c.server_revision,
                u.display_name AS author_display_name,
                u.photo_url   AS author_photo_url
           FROM comments c
           LEFT JOIN users u ON u.id = c.created_by
          WHERE c.card_id = ?
            AND c.deleted_at IS NULL
            AND c.visibility_scope IN (${placeholders})
          ORDER BY c.created_at ASC, c.id ASC`,
      )
      .bind(cardId, ...scopes),
  );
  return rows;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateCommentParams {
  db: D1Database;
  cardId: string;
  userId: string;
  actorName: string | null;
  input: {
    id: string;
    body: string;
    visibility_scope: CommentVisibilityScope;
  };
}

export async function createComment(
  params: CreateCommentParams,
): Promise<CommentRowView> {
  const { db, cardId, userId, actorName, input } = params;
  const meta = await loadCardMeta(db, cardId);

  const existing = await one<{ id: string }>(
    db.prepare('SELECT id FROM comments WHERE id = ?').bind(input.id),
  );
  if (existing) throw Errors.conflict('Komentar dengan ID tersebut sudah ada.');

  const now = nowMillis();
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO comments (
           id, workspace_id, board_id, card_id, body, visibility_scope,
           created_by, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(
        input.id, meta.workspace_id, meta.board_id, cardId,
        input.body, input.visibility_scope,
        userId, now, now,
      ),
    buildActivityLogInsert(db, {
      workspace_id: meta.workspace_id,
      board_id: meta.board_id,
      entity_type: 'comment',
      entity_id: input.id,
      actor_id: userId,
      action_type: 'comment.created',
      category: 'comments',
      summary: `${actorName ?? 'Pengguna'} menambahkan komentar pada kartu ${meta.title}.`,
      metadata_json: JSON.stringify({
        card_id: cardId,
        visibility_scope: input.visibility_scope,
      }),
      visibility_scope: input.visibility_scope === 'external_visible'
        ? 'external_visible'
        : 'board_members',
      deep_link_uri: `/app/workspaces/${meta.workspace_id}/boards/${meta.board_id}?card=${cardId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: meta.workspace_id,
      board_id: meta.board_id,
      entity_type: 'comment',
      entity_id: input.id,
      action: 'commented',
      payload: {
        workspace_id: meta.workspace_id,
        board_id: meta.board_id,
        card_id: cardId,
        comment_id: input.id,
      },
      after: {
        id: input.id,
        card_id: cardId,
        body_preview: input.body.slice(0, 200),
        visibility_scope: input.visibility_scope,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: 1,
      deep_link_uri: `/app/workspaces/${meta.workspace_id}/boards/${meta.board_id}?card=${cardId}`,
    }),
  ];
  await batch(db, stmts);
  return loadCommentRow(db, input.id);
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export interface UpdateCommentParams {
  db: D1Database;
  commentId: string;
  userId: string;
  actorName: string | null;
  canModerate: boolean;
  input: {
    body: string;
    expected_revision: number;
    visibility_scope?: CommentVisibilityScope;
  };
}

export async function updateComment(
  params: UpdateCommentParams,
): Promise<CommentRowView> {
  const { db, commentId, userId, actorName, canModerate, input } = params;
  const before = await loadCommentRow(db, commentId);
  if (before.deleted_at !== null) {
    throw Errors.forbidden('Komentar tidak ditemukan atau Anda tidak memiliki akses.');
  }
  const isOwner = before.created_by === userId;
  if (!isOwner && !canModerate) {
    throw Errors.forbidden('Anda tidak memiliki izin untuk mengubah komentar ini.');
  }
  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Komentar sudah diperbarui oleh pengguna lain.',
    );
  }
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;
  const nextBody = input.body;
  const nextScope = input.visibility_scope ?? before.visibility_scope;

  const meta = await loadCardMeta(db, before.card_id);

  await batch(db, [
    db
      .prepare(
        `UPDATE comments
            SET body = ?, visibility_scope = ?, updated_at = ?,
                server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        nextBody,
        nextScope,
        now,
        nextRevision,
        commentId,
        before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'comment',
      entity_id: commentId,
      actor_id: userId,
      action_type: 'comment.updated',
      category: 'comments',
      summary: `${actorName ?? 'Pengguna'} memperbarui komentar pada kartu ${meta.title}.`,
      metadata_json: JSON.stringify({
        card_id: before.card_id,
        visibility_scope: nextScope,
      }),
      visibility_scope:
        nextScope === 'external_visible' ? 'external_visible' : 'board_members',
      deep_link_uri: `/app/workspaces/${before.workspace_id}/boards/${before.board_id}?card=${before.card_id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'comment',
      entity_id: commentId,
      action: 'updated',
      payload: {
        workspace_id: before.workspace_id,
        board_id: before.board_id,
        card_id: before.card_id,
        comment_id: commentId,
      },
      before: { body_preview: before.body.slice(0, 200) },
      after: { body_preview: nextBody.slice(0, 200), visibility_scope: nextScope },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
      deep_link_uri: `/app/workspaces/${before.workspace_id}/boards/${before.board_id}?card=${before.card_id}`,
    }),
  ]);

  return loadCommentRow(db, commentId);
}

// ---------------------------------------------------------------------------
// Soft delete
// ---------------------------------------------------------------------------

export interface DeleteCommentParams {
  db: D1Database;
  commentId: string;
  userId: string;
  actorName: string | null;
  canModerate: boolean;
  expectedRevision: number;
}

export async function softDeleteComment(
  params: DeleteCommentParams,
): Promise<CommentRowView> {
  const { db, commentId, userId, actorName, canModerate, expectedRevision } = params;
  const before = await loadCommentRow(db, commentId);
  if (before.deleted_at !== null) {
    throw Errors.forbidden('Komentar sudah dihapus.');
  }
  const isOwner = before.created_by === userId;
  if (!isOwner && !canModerate) {
    throw Errors.forbidden('Anda tidak memiliki izin untuk menghapus komentar ini.');
  }
  if (before.server_revision !== expectedRevision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Komentar sudah diperbarui oleh pengguna lain.',
    );
  }

  const meta = await loadCardMeta(db, before.card_id);
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE comments
            SET deleted_at = ?, deleted_by = ?, updated_at = ?,
                server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(now, userId, now, nextRevision, commentId, before.server_revision),
    buildActivityLogInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'comment',
      entity_id: commentId,
      actor_id: userId,
      action_type: 'comment.deleted',
      category: 'deletions',
      summary: `${actorName ?? 'Pengguna'} menghapus komentar pada kartu ${meta.title}.`,
      metadata_json: JSON.stringify({
        card_id: before.card_id,
      }),
      visibility_scope: 'board_members',
      deep_link_uri: `/app/workspaces/${before.workspace_id}/boards/${before.board_id}?card=${before.card_id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: before.workspace_id,
      board_id: before.board_id,
      entity_type: 'comment',
      entity_id: commentId,
      action: 'deleted',
      payload: {
        workspace_id: before.workspace_id,
        board_id: before.board_id,
        card_id: before.card_id,
        comment_id: commentId,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
      deep_link_uri: `/app/workspaces/${before.workspace_id}/boards/${before.board_id}?card=${before.card_id}`,
    }),
  ]);

  return loadCommentRow(db, commentId);
}
