// apps/worker/src/kanban/position-service.ts
//
// Helper untuk membaca posisi terakhir list/card dari D1 dan meng-generate
// posisi baru ketika klien tidak menyertakannya di request. Di atas ini,
// semua operasi posisi sisi Worker bersandar pada `packages/shared/position.ts`.

import type { D1Database } from '@cloudflare/workers-types';
import {
  getInitialPosition,
  getPositionAfter,
  getPositionBefore,
  getPositionBetween,
  sortByPosition,
  type HasPosition,
} from '@new-trello/shared';
import { all, one } from '../db/d1.js';

export { getInitialPosition, getPositionAfter, getPositionBefore, getPositionBetween };

export async function getLastListPosition(
  db: D1Database,
  boardId: string,
): Promise<string | null> {
  const row = await one<{ position: string }>(
    db
      .prepare(
        `SELECT position FROM lists
          WHERE board_id = ? AND deleted_at IS NULL
          ORDER BY position DESC LIMIT 1`,
      )
      .bind(boardId),
  );
  return row?.position ?? null;
}

export async function getLastCardPosition(
  db: D1Database,
  listId: string,
): Promise<string | null> {
  const row = await one<{ position: string }>(
    db
      .prepare(
        `SELECT position FROM cards
          WHERE list_id = ? AND deleted_at IS NULL
          ORDER BY position DESC LIMIT 1`,
      )
      .bind(listId),
  );
  return row?.position ?? null;
}

/** Ambil semua posisi di list (untuk validasi / debug rebalance). */
export async function getCardPositions(
  db: D1Database,
  listId: string,
): Promise<HasPosition[]> {
  const rows = await all<{ position: string }>(
    db
      .prepare(
        `SELECT position FROM cards
          WHERE list_id = ? AND deleted_at IS NULL`,
      )
      .bind(listId),
  );
  return sortByPosition(rows);
}

/** Generate posisi awal untuk list/card baru. */
export function generatePositionAfter(lastPosition: string | null): string {
  if (!lastPosition) return getInitialPosition();
  return getPositionAfter(lastPosition);
}
