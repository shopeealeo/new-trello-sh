// apps/worker/src/context/board-context.ts

import type { D1Database } from '@cloudflare/workers-types';
import { all, one } from '../db/d1.js';
import { safeJsonParse } from '../utils/json.js';
import type {
  InlinePermissions,
  LoadedBoard,
  LoadedBoardMember,
  LoadedPermissionContext,
  LoadedPermissionOverride,
} from '../permissions/permission-types.js';
import { loadWorkspaceContext } from './workspace-context.js';

export async function loadBoardContext(
  db: D1Database,
  userId: string,
  boardId: string,
): Promise<LoadedPermissionContext> {
  const board = await one<LoadedBoard>(
    db
      .prepare(
        `SELECT id, workspace_id, name, slug, visibility,
                deleted_at, archived_at, created_by
           FROM boards WHERE id = ?`,
      )
      .bind(boardId),
  );

  if (!board) return { board: null };

  const ws = await loadWorkspaceContext(db, userId, board.workspace_id);

  const boardMember = await one<LoadedBoardMember>(
    db
      .prepare(
        `SELECT id, board_id, user_id, role, permissions_json, status
           FROM board_members
          WHERE board_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(boardId, userId),
  );

  const boardOverrides = await all<LoadedPermissionOverride>(
    db
      .prepare(
        `SELECT permission_key, effect
           FROM board_permission_overrides
          WHERE board_id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .bind(boardId, userId),
  );

  let boardInlinePermissions: InlinePermissions | null = null;
  if (boardMember?.permissions_json) {
    const parsed = safeJsonParse<Record<string, unknown>>(boardMember.permissions_json);
    if (parsed && typeof parsed === 'object') {
      const clean: InlinePermissions = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (v === 'allow' || v === 'deny') clean[k] = v;
      }
      boardInlinePermissions = clean;
    }
  }

  return {
    ...ws,
    board,
    boardMember,
    boardOverrides,
    boardInlinePermissions,
  };
}
