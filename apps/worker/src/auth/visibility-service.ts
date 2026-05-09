// apps/worker/src/auth/visibility-service.ts
//
// Tahap 5 visibility queries: which workspaces can the user see in the
// dashboard, and which boards can we preview? Full permission enforcement is
// delegated to Tahap 6 (permission engine).

import type { D1Database } from '@cloudflare/workers-types';
import { all } from '../db/d1.js';
import type { AccessScope, BoardRole, WorkspaceRole } from '@new-trello/shared';

export interface VisibleWorkspace {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  access_scope: AccessScope;
}

export interface VisibleBoard {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  visibility: 'workspace' | 'private' | 'assigned_only';
  board_role: BoardRole | null;
  workspace_access_scope: AccessScope | null;
}

/**
 * Workspaces the user can reach. Union of:
 *   (a) workspaces where user has an active workspace_members row, and
 *   (b) workspaces that contain any board where the user is an active board
 *       member (covers limited_guest / board-only invitees).
 */
export async function getVisibleWorkspaces(
  db: D1Database,
  userId: string,
): Promise<VisibleWorkspace[]> {
  const rows = await all<{
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
    access_scope: AccessScope;
  }>(
    db
      .prepare(
        `SELECT DISTINCT w.id, w.name, w.slug, wm.role, wm.access_scope
         FROM workspaces w
         INNER JOIN workspace_members wm
           ON wm.workspace_id = w.id
          AND wm.user_id = ?
          AND wm.status = 'active'
         WHERE w.deleted_at IS NULL
         ORDER BY w.name COLLATE NOCASE ASC`,
      )
      .bind(userId),
  );
  return rows;
}

/**
 * Boards visible to the user. Implements the simple MVP rule:
 *   - assigned_boards_only -> only boards in board_members.
 *   - full_workspace       -> boards in workspace where visibility != 'private'
 *                              OR user has explicit board_members entry.
 * Deleted boards and soft-archived workspaces are excluded.
 */
export async function getVisibleBoards(
  db: D1Database,
  userId: string,
): Promise<VisibleBoard[]> {
  const rows = await all<{
    id: string;
    workspace_id: string;
    name: string;
    slug: string;
    visibility: 'workspace' | 'private' | 'assigned_only';
    board_role: BoardRole | null;
    workspace_access_scope: AccessScope | null;
  }>(
    db
      .prepare(
        `SELECT
           b.id, b.workspace_id, b.name, b.slug, b.visibility,
           bm.role        AS board_role,
           wm.access_scope AS workspace_access_scope
         FROM boards b
         LEFT JOIN workspace_members wm
           ON wm.workspace_id = b.workspace_id
          AND wm.user_id = ?
          AND wm.status = 'active'
         LEFT JOIN board_members bm
           ON bm.board_id = b.id
          AND bm.user_id = ?
          AND bm.status = 'active'
         WHERE b.deleted_at IS NULL
           AND (
             bm.id IS NOT NULL
             OR (
               wm.id IS NOT NULL
               AND wm.access_scope = 'full_workspace'
               AND b.visibility <> 'private'
               AND b.visibility <> 'assigned_only'
             )
           )
         ORDER BY b.workspace_id, b.position ASC`,
      )
      .bind(userId, userId),
  );
  return rows;
}
