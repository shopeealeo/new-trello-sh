// apps/worker/src/context/card-context.ts

import type { D1Database } from '@cloudflare/workers-types';
import { one } from '../db/d1.js';
import type { LoadedPermissionContext } from '../permissions/permission-types.js';
import { loadBoardContext } from './board-context.js';

export async function loadCardContext(
  db: D1Database,
  userId: string,
  cardId: string,
): Promise<LoadedPermissionContext & { cardCreatedBy?: string | null }> {
  const card = await one<{
    id: string;
    board_id: string;
    list_id: string;
    created_by: string;
    deleted_at: number | null;
  }>(
    db
      .prepare(
        `SELECT id, board_id, list_id, created_by, deleted_at
           FROM cards WHERE id = ?`,
      )
      .bind(cardId),
  );

  if (!card) return { board: null };
  if (card.deleted_at !== null) {
    // Surface the inaccessible resource up to the resolver.
    return { board: null, resourceOwnerId: card.created_by };
  }

  const ctx = await loadBoardContext(db, userId, card.board_id);
  return {
    ...ctx,
    resourceOwnerId: card.created_by,
    cardCreatedBy: card.created_by,
  };
}
