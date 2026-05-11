// apps/worker/src/kanban/kanban-service.ts
//
// Snapshot endpoint GET /boards/:boardId/kanban. Satu roundtrip mengambil
// metadata papan, seluruh list aktif, seluruh card aktif, dan preferensi
// koleps per user. Frontend Tahap 11 memakai data ini sebagai sumber awal
// `kanban-store.ts` sebelum optimistic mutation diterapkan.

import type { D1Database } from '@cloudflare/workers-types';
import { all, one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import { listCardsForBoard, type CardRowView } from './card-service.js';
import { listListsForBoard, type ListRowView } from './list-service.js';

export interface BoardMinimalView {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  visibility: 'workspace' | 'private' | 'assigned_only';
  archived_at: number | null;
  server_revision: number;
  background_type: 'color' | 'gradient' | 'image' | null;
  background_value: string | null;
}

export interface ListWithCardsView extends ListRowView {
  is_collapsed: boolean;
  card_count: number;
  cards: (CardRowView & { labels: CardLabelView[]; attachment_count: number; comment_count: number; cover: CardCoverView | null })[];
}

export interface CardLabelView {
  id: string;
  name: string;
  color: string;
}

export interface CardCoverView {
  attachment_id: string;
  canonical_url: string | null;
  thumb_url: string | null;
}

export interface KanbanSnapshotView {
  board: BoardMinimalView;
  lists: ListWithCardsView[];
}

export async function getKanbanSnapshot(params: {
  db: D1Database;
  userId: string;
  boardId: string;
  includeArchived?: boolean;
}): Promise<KanbanSnapshotView> {
  const { db, userId, boardId, includeArchived } = params;

  const board = await one<BoardMinimalView & { deleted_at: number | null }>(
    db
      .prepare(
        `SELECT id, workspace_id, name, slug, visibility,
                archived_at, deleted_at, server_revision,
                background_type, background_value
           FROM boards WHERE id = ?`,
      )
      .bind(boardId),
  );
  if (!board || board.deleted_at !== null) {
    throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }

  const [lists, cards, preferences, cardLabels, cardCounts, cardCovers] = await Promise.all([
    listListsForBoard(db, boardId, includeArchived ? { includeArchived: true } : {}),
    listCardsForBoard(db, boardId, includeArchived ? { includeArchived: true } : {}),
    all<{ list_id: string; is_collapsed: number }>(
      db
        .prepare(
          `SELECT list_id, is_collapsed
             FROM user_list_preferences
            WHERE user_id = ?
              AND list_id IN (
                SELECT id FROM lists WHERE board_id = ? AND deleted_at IS NULL
              )`,
        )
        .bind(userId, boardId),
    ),
    all<{ card_id: string; label_id: string; name: string; color: string }>(
      db
        .prepare(
          `SELECT cl.card_id, l.id as label_id, l.name, l.color
             FROM card_labels cl
             JOIN labels l ON l.id = cl.label_id
            WHERE cl.removed_at IS NULL
              AND l.deleted_at IS NULL
              AND l.board_id = ?`,
        )
        .bind(boardId),
    ),
    all<{ card_id: string; attachment_count: number; comment_count: number }>(
      db
        .prepare(
          `SELECT c.id as card_id,
                  (SELECT COUNT(*) FROM attachments a WHERE a.card_id = c.id AND a.deleted_at IS NULL) as attachment_count,
                  (SELECT COUNT(*) FROM comments cc WHERE cc.card_id = c.id AND cc.deleted_at IS NULL) as comment_count
             FROM cards c
            WHERE c.board_id = ? AND c.deleted_at IS NULL`,
        )
        .bind(boardId),
    ),
    all<{ card_id: string; attachment_id: string; canonical_url: string | null; thumb_url: string | null }>(
      db
        .prepare(
          `SELECT c.id as card_id, a.id as attachment_id,
                  a.canonical_url,
                  a.thumbnail_url as thumb_url
             FROM cards c
             JOIN attachments a ON a.id = c.cover_attachment_id
            WHERE c.board_id = ?
              AND c.deleted_at IS NULL
              AND a.deleted_at IS NULL`,
        )
        .bind(boardId),
    ),
  ]);

  const collapseMap = new Map<string, boolean>();
  for (const p of preferences) {
    collapseMap.set(p.list_id, p.is_collapsed === 1);
  }

  const labelsByCard = new Map<string, CardLabelView[]>();
  for (const cl of cardLabels) {
    if (!labelsByCard.has(cl.card_id)) labelsByCard.set(cl.card_id, []);
    labelsByCard.get(cl.card_id)!.push({
      id: cl.label_id,
      name: cl.name,
      color: cl.color,
    });
  }

  const countsByCard = new Map<string, { attachment_count: number; comment_count: number }>();
  for (const cc of cardCounts) {
    countsByCard.set(cc.card_id, {
      attachment_count: cc.attachment_count,
      comment_count: cc.comment_count,
    });
  }

  const coverByCard = new Map<string, CardCoverView>();
  for (const cover of cardCovers) {
    coverByCard.set(cover.card_id, {
      attachment_id: cover.attachment_id,
      canonical_url: cover.canonical_url,
      thumb_url: cover.thumb_url,
    });
  }

  const cardsByList = new Map<string, (CardRowView & { labels: CardLabelView[]; attachment_count: number; comment_count: number; cover: CardCoverView | null })[]>();
  for (const c of cards) {
    if (!cardsByList.has(c.list_id)) cardsByList.set(c.list_id, []);
    const counts = countsByCard.get(c.id) ?? { attachment_count: 0, comment_count: 0 };
    cardsByList.get(c.list_id)!.push({
      ...c,
      labels: labelsByCard.get(c.id) ?? [],
      attachment_count: counts.attachment_count,
      comment_count: counts.comment_count,
      cover: coverByCard.get(c.id) ?? null,
    });
  }

  const listsWithCards: ListWithCardsView[] = lists.map((l) => {
    const listCards = cardsByList.get(l.id) ?? [];
    return {
      ...l,
      is_collapsed: collapseMap.get(l.id) ?? false,
      card_count: listCards.length,
      cards: listCards,
    };
  });

  const boardMinimal: BoardMinimalView = {
    id: board.id,
    workspace_id: board.workspace_id,
    name: board.name,
    slug: board.slug,
    visibility: board.visibility,
    archived_at: board.archived_at,
    server_revision: board.server_revision,
    background_type: board.background_type,
    background_value: board.background_value,
  };

  return { board: boardMinimal, lists: listsWithCards };
}
