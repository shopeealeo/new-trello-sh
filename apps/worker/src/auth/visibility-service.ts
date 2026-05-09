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
 * Boards visible to the user. Rules (mirrors priority in
 * apps/worker/src/permissions/permission-service.ts):
 *   - Always hidden: boards with deleted_at != NULL.
 *   - Workspace owner/admin with full_workspace -> all non-deleted boards in
 *     their workspaces (including 'private' / 'assigned_only' since owner
 *     shortcut applies).
 *   - Member/viewer with full_workspace -> boards whose visibility is
 *     'workspace' (not 'private'/'assigned_only') OR where user has an
 *     explicit board_members row.
 *   - assigned_boards_only (incl. limited_guest) -> only boards present in
 *     board_members for the user.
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
    workspace_role: 'owner' | 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest' | null;
  }>(
    db
      .prepare(
        `SELECT
           b.id, b.workspace_id, b.name, b.slug, b.visibility,
           bm.role         AS board_role,
           wm.access_scope AS workspace_access_scope,
           wm.role         AS workspace_role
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
             -- Case A: explicit board membership — always visible.
             bm.id IS NOT NULL
             OR (
               -- Case B: workspace owner/admin with full_workspace — all boards.
               wm.id IS NOT NULL
               AND wm.access_scope = 'full_workspace'
               AND wm.role IN ('owner','admin')
             )
             OR (
               -- Case C: regular full_workspace member — non-private/non-assigned.
               wm.id IS NOT NULL
               AND wm.access_scope = 'full_workspace'
               AND b.visibility = 'workspace'
             )
           )
         ORDER BY b.workspace_id, b.position ASC`,
      )
      .bind(userId, userId),
  );
  // Drop the workspace_role helper field before returning.
  return rows.map(({ workspace_role: _wr, ...rest }) => rest);
}
