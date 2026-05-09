// apps/worker/src/context/list-context.ts

import type { D1Database } from '@cloudflare/workers-types';
import { one } from '../db/d1.js';
import type { LoadedPermissionContext } from '../permissions/permission-types.js';
import { loadBoardContext } from './board-context.js';

export async function loadListContext(
  db: D1Database,
  userId: string,
  listId: string,
): Promise<LoadedPermissionContext> {
  const list = await one<{
    id: string;
    board_id: string;
    deleted_at: number | null;
  }>(
    db.prepare('SELECT id, board_id, deleted_at FROM lists WHERE id = ?').bind(listId),
  );
  if (!list || list.deleted_at !== null) return { board: null };
  return loadBoardContext(db, userId, list.board_id);
}
