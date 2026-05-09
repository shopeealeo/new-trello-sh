// apps/worker/src/boards/board-member-service.ts

import type { D1Database } from '@cloudflare/workers-types';
import type { BoardRole } from '@new-trello/shared';
import { all, batch, one } from '../db/d1.js';
import { ApiError } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';

export interface BoardMemberView {
  id: string;
  board_id: string;
  user_id: string;
  display_name: string | null;
  email: string;
  photo_url: string | null;
  role: BoardRole;
  permissions_json: string | null;
  status: 'active' | 'suspended' | 'removed';
  joined_at: number;
}

export async function listBoardMembers(
  db: D1Database,
  boardId: string,
  opts: { includeRemoved?: boolean } = {},
): Promise<BoardMemberView[]> {
  return all<BoardMemberView>(
    db
      .prepare(
        `SELECT bm.id, bm.board_id, bm.user_id,
                u.display_name, u.email, u.photo_url,
                bm.role, bm.permissions_json, bm.status, bm.joined_at
           FROM board_members bm
           INNER JOIN users u ON u.id = bm.user_id
          WHERE bm.board_id = ?
            AND (? = 1 OR bm.status <> 'removed')
          ORDER BY u.display_name COLLATE NOCASE ASC`,
      )
      .bind(boardId, opts.includeRemoved ? 1 : 0),
  );
}

export interface UpdateBoardMemberParams {
  db: D1Database;
  boardId: string;
  workspaceId: string;
  targetUserId: string;
  actorUserId: string;
  actorName: string | null;
  role: BoardRole;
  permissions_json: string | null;
}

export async function updateBoardMember(
  params: UpdateBoardMemberParams,
): Promise<BoardMemberView> {
  const {
    db, boardId, workspaceId, targetUserId, actorUserId, actorName,
    role: nextRole, permissions_json: nextJson,
  } = params;

  const existing = await one<{
    id: string; role: BoardRole; permissions_json: string | null; status: string;
  }>(
    db
      .prepare(
        `SELECT id, role, permissions_json, status FROM board_members
          WHERE board_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(boardId, targetUserId),
  );
  if (!existing) {
    throw new ApiError(404, 'FORBIDDEN', 'Anggota papan tidak ditemukan.');
  }

  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE board_members
            SET role = ?, permissions_json = ?, updated_at = ?,
                server_revision = server_revision + 1
          WHERE id = ?`,
      )
      .bind(nextRole, nextJson, now, existing.id),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_member',
      entity_id: targetUserId,
      actor_id: actorUserId,
      action_type: 'board.member.role_changed',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} mengubah peran anggota papan menjadi ${nextRole}.`,
      before_json: JSON.stringify({
        role: existing.role,
        permissions_json: existing.permissions_json,
      }),
      after_json: JSON.stringify({
        role: nextRole,
        permissions_json: nextJson,
      }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${workspaceId}/b/${boardId}?members=1`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_member',
      entity_id: existing.id,
      action: 'updated',
      payload: {
        workspace_id: workspaceId,
        board_id: boardId,
        user_id: targetUserId,
        role: nextRole,
      },
      before: { role: existing.role },
      after: { role: nextRole },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);

  const fresh = await one<BoardMemberView>(
    db
      .prepare(
        `SELECT bm.id, bm.board_id, bm.user_id,
                u.display_name, u.email, u.photo_url,
                bm.role, bm.permissions_json, bm.status, bm.joined_at
           FROM board_members bm
           INNER JOIN users u ON u.id = bm.user_id
          WHERE bm.id = ?`,
      )
      .bind(existing.id),
  );
  if (!fresh) throw new ApiError(500, 'INTERNAL_ERROR', 'Terjadi kesalahan internal.');
  return fresh;
}

export interface RemoveBoardMemberParams {
  db: D1Database;
  boardId: string;
  workspaceId: string;
  targetUserId: string;
  actorUserId: string;
  actorName: string | null;
}

export async function removeBoardMember(
  params: RemoveBoardMemberParams,
): Promise<void> {
  const { db, boardId, workspaceId, targetUserId, actorUserId, actorName } = params;
  const existing = await one<{ id: string; role: BoardRole }>(
    db
      .prepare(
        `SELECT id, role FROM board_members
          WHERE board_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(boardId, targetUserId),
  );
  if (!existing) {
    throw new ApiError(404, 'FORBIDDEN', 'Anggota papan tidak ditemukan.');
  }

  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE board_members
            SET status = 'removed', updated_at = ?,
                server_revision = server_revision + 1
          WHERE id = ?`,
      )
      .bind(now, existing.id),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_member',
      entity_id: targetUserId,
      actor_id: actorUserId,
      action_type: 'board.member.removed',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} menghapus anggota dari papan.`,
      before_json: JSON.stringify({ role: existing.role }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${workspaceId}/b/${boardId}?members=1`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_member',
      entity_id: existing.id,
      action: 'deleted',
      payload: {
        workspace_id: workspaceId,
        board_id: boardId,
        user_id: targetUserId,
      },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);
}

/** Defensive helper for future API routes that might try to remove the last
 *  board_admin. For Tahap 8 we document the recoverability rule (workspace
 *  owner/admin can always re-manage via workspace role), so the only hard
 *  check is that the target row exists and is not already removed. */
export async function ensureBoardManagementRecoverable(
  _db: D1Database,
  _boardId: string,
): Promise<void> {
  // Workspace owner/admin retain board management via workspace role mapped
  // to virtual board_admin in the permission engine; no hard constraint
  // enforced here. Future strict mode could assert at least one board_admin.
}
