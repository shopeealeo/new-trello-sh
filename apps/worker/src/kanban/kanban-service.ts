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
}

export interface ListWithCardsView extends ListRowView {
  is_collapsed: boolean;
  card_count: number;
  cards: CardRowView[];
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
                archived_at, deleted_at, server_revision
           FROM boards WHERE id = ?`,
      )
      .bind(boardId),
  );
  if (!board || board.deleted_at !== null) {
    throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
  }

  const [lists, cards, preferences] = await Promise.all([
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
  ]);

  const collapseMap = new Map<string, boolean>();
  for (const p of preferences) {
    collapseMap.set(p.list_id, p.is_collapsed === 1);
  }

  const cardsByList = new Map<string, CardRowView[]>();
  for (const c of cards) {
    if (!cardsByList.has(c.list_id)) cardsByList.set(c.list_id, []);
    cardsByList.get(c.list_id)!.push(c);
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
  };

  return { board: boardMinimal, lists: listsWithCards };
}
