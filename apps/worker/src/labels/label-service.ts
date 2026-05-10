// apps/worker/src/labels/label-service.ts
//
// CRUD service for board-scoped labels and card-label attachments.

import type { D1Database } from '@cloudflare/workers-types';
import { one, all, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { Errors, ApiError } from '../http/errors.js';

export interface LabelRow {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  color: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface CardLabelRow {
  id: string;
  card_id: string;
  label_id: string;
  attached_by: string | null;
  attached_at: number;
  removed_at: number | null;
}

// --- Board labels ---

export async function listBoardLabels(
  db: D1Database,
  boardId: string,
): Promise<LabelRow[]> {
  return all<LabelRow>(
    db.prepare(
      'SELECT id, workspace_id, board_id, name, color, created_by, created_at, updated_at, deleted_at FROM labels WHERE board_id = ? AND deleted_at IS NULL ORDER BY created_at ASC',
    ).bind(boardId),
  );
}

export async function createLabel(
  db: D1Database,
  params: {
    id: string;
    workspace_id: string;
    board_id: string;
    name: string;
    color: string;
    created_by: string;
  },
): Promise<LabelRow> {
  const now = nowMillis();
  await run(
    db.prepare(
      'INSERT INTO labels (id, workspace_id, board_id, name, color, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(params.id, params.workspace_id, params.board_id, params.name, params.color, params.created_by, now, now),
  );
  const row = await one<LabelRow>(
    db.prepare(
      'SELECT id, workspace_id, board_id, name, color, created_by, created_at, updated_at, deleted_at FROM labels WHERE id = ?',
    ).bind(params.id),
  );
  if (!row) throw Errors.internal('Label baru tidak ditemukan setelah insert.');
  return row;
}

export async function updateLabel(
  db: D1Database,
  labelId: string,
  patch: { name?: string; color?: string },
): Promise<LabelRow> {
  const now = nowMillis();
  // Build dynamic update — at most 2 optional fields + updated_at
  if (patch.name !== undefined && patch.color !== undefined) {
    await run(
      db.prepare('UPDATE labels SET name = ?, color = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .bind(patch.name, patch.color, now, labelId),
    );
  } else if (patch.name !== undefined) {
    await run(
      db.prepare('UPDATE labels SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .bind(patch.name, now, labelId),
    );
  } else if (patch.color !== undefined) {
    await run(
      db.prepare('UPDATE labels SET color = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .bind(patch.color, now, labelId),
    );
  }
  const row = await one<LabelRow>(
    db.prepare(
      'SELECT id, workspace_id, board_id, name, color, created_by, created_at, updated_at, deleted_at FROM labels WHERE id = ?',
    ).bind(labelId),
  );
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Label tidak ditemukan.');
  return row;
}

export async function deleteLabel(
  db: D1Database,
  labelId: string,
  userId: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db.prepare('UPDATE labels SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
      .bind(now, userId, now, labelId),
  );
}

// --- Card labels ---

export async function listCardLabels(
  db: D1Database,
  cardId: string,
): Promise<(LabelRow & { card_label_id: string })[]> {
  return all<LabelRow & { card_label_id: string }>(
    db.prepare(
      `SELECT l.id, l.workspace_id, l.board_id, l.name, l.color, l.created_by, l.created_at, l.updated_at, l.deleted_at, cl.id as card_label_id
       FROM card_labels cl
       JOIN labels l ON l.id = cl.label_id
       WHERE cl.card_id = ? AND cl.removed_at IS NULL AND l.deleted_at IS NULL
       ORDER BY l.created_at ASC`,
    ).bind(cardId),
  );
}

export async function attachLabelToCard(
  db: D1Database,
  params: { cardId: string; labelId: string; userId: string },
): Promise<CardLabelRow> {
  const existing = await one<CardLabelRow>(
    db.prepare(
      'SELECT id, card_id, label_id, attached_by, attached_at, removed_at FROM card_labels WHERE card_id = ? AND label_id = ? AND removed_at IS NULL',
    ).bind(params.cardId, params.labelId),
  );
  if (existing) return existing;

  const id = createId();
  const now = nowMillis();
  await run(
    db.prepare('INSERT INTO card_labels (id, card_id, label_id, attached_by, attached_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, params.cardId, params.labelId, params.userId, now),
  );
  return { id, card_id: params.cardId, label_id: params.labelId, attached_by: params.userId, attached_at: now, removed_at: null };
}

export async function detachLabelFromCard(
  db: D1Database,
  params: { cardId: string; labelId: string; userId: string },
): Promise<void> {
  const now = nowMillis();
  await run(
    db.prepare('UPDATE card_labels SET removed_at = ?, removed_by = ? WHERE card_id = ? AND label_id = ? AND removed_at IS NULL')
      .bind(now, params.userId, params.cardId, params.labelId),
  );
}
