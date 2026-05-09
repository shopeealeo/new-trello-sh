// apps/worker/src/boards/board-permission-service.ts

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { isBoardApplicablePermission } from '@new-trello/shared';
import { all, batch, one } from '../db/d1.js';
import { ApiError } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

export interface BoardOverrideView {
  id: string;
  board_id: string;
  user_id: string;
  permission_key: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  created_by: string | null;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

export async function getBoardUserPermissions(
  db: D1Database,
  boardId: string,
  userId: string,
): Promise<{
  role: string | null;
  permissions_json: string | null;
  overrides: BoardOverrideView[];
}> {
  const member = await one<{ role: string; permissions_json: string | null }>(
    db
      .prepare(
        `SELECT role, permissions_json FROM board_members
          WHERE board_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(boardId, userId),
  );
  const overrides = await all<BoardOverrideView>(
    db
      .prepare(
        `SELECT id, board_id, user_id, permission_key, effect, reason,
                created_by, created_at, revoked_at, revoked_by
           FROM board_permission_overrides
          WHERE board_id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .bind(boardId, userId),
  );
  return {
    role: member?.role ?? null,
    permissions_json: member?.permissions_json ?? null,
    overrides,
  };
}

export interface UpsertOverrideParams {
  db: D1Database;
  boardId: string;
  workspaceId: string;
  targetUserId: string;
  permissionKey: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  actorUserId: string;
  actorName: string | null;
}

export async function upsertBoardPermissionOverride(
  params: UpsertOverrideParams,
): Promise<BoardOverrideView> {
  const {
    db, boardId, workspaceId, targetUserId, permissionKey, effect, reason,
    actorUserId, actorName,
  } = params;

  if (!isBoardApplicablePermission(permissionKey)) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Izin tidak valid untuk konteks papan.',
      { permission_key: permissionKey },
    );
  }

  const existing = await one<{
    id: string; effect: 'allow' | 'deny'; reason: string | null;
  }>(
    db
      .prepare(
        `SELECT id, effect, reason FROM board_permission_overrides
          WHERE board_id = ? AND user_id = ? AND permission_key = ?
            AND revoked_at IS NULL`,
      )
      .bind(boardId, targetUserId, permissionKey),
  );

  const now = nowMillis();
  const statements: D1PreparedStatement[] = [];
  let overrideId: string;

  if (existing) {
    overrideId = existing.id;
    statements.push(
      db
        .prepare(
          `UPDATE board_permission_overrides
              SET effect = ?, reason = ?
            WHERE id = ? AND revoked_at IS NULL`,
        )
        .bind(effect, reason, existing.id),
    );
  } else {
    overrideId = createId();
    statements.push(
      db
        .prepare(
          `INSERT INTO board_permission_overrides (
             id, board_id, user_id, permission_key, effect, reason,
             created_by, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          overrideId, boardId, targetUserId, permissionKey, effect, reason,
          actorUserId, now,
        ),
    );
  }

  statements.push(
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_permission',
      entity_id: overrideId,
      actor_id: actorUserId,
      action_type: 'board.permission.overridden',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} mengubah izin anggota pada papan ini.`,
      before_json: existing ? JSON.stringify({ effect: existing.effect }) : null,
      after_json: JSON.stringify({ effect, permission_key: permissionKey }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${workspaceId}/b/${boardId}?permissions=${targetUserId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_permission',
      entity_id: overrideId,
      action: 'updated',
      payload: {
        workspace_id: workspaceId,
        board_id: boardId,
        user_id: targetUserId,
        permission_key: permissionKey,
        effect,
      },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  );

  await batch(db, statements);

  return {
    id: overrideId,
    board_id: boardId,
    user_id: targetUserId,
    permission_key: permissionKey,
    effect,
    reason,
    created_by: existing ? null : actorUserId,
    created_at: existing ? now : now,
    revoked_at: null,
    revoked_by: null,
  };
}

export interface RevokeOverrideParams {
  db: D1Database;
  boardId: string;
  workspaceId: string;
  targetUserId: string;
  permissionKey: string;
  actorUserId: string;
  actorName: string | null;
}

export async function revokeBoardPermissionOverride(
  params: RevokeOverrideParams,
): Promise<void> {
  const {
    db, boardId, workspaceId, targetUserId, permissionKey,
    actorUserId, actorName,
  } = params;

  const existing = await one<{ id: string; effect: 'allow' | 'deny' }>(
    db
      .prepare(
        `SELECT id, effect FROM board_permission_overrides
          WHERE board_id = ? AND user_id = ? AND permission_key = ?
            AND revoked_at IS NULL`,
      )
      .bind(boardId, targetUserId, permissionKey),
  );
  if (!existing) {
    throw new ApiError(
      404,
      'FORBIDDEN',
      'Override izin tidak ditemukan.',
    );
  }

  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE board_permission_overrides
            SET revoked_at = ?, revoked_by = ?
          WHERE id = ?`,
      )
      .bind(now, actorUserId, existing.id),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_permission',
      entity_id: existing.id,
      actor_id: actorUserId,
      action_type: 'board.permission.override_removed',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} menghapus override izin anggota pada papan ini.`,
      before_json: JSON.stringify({
        permission_key: permissionKey,
        effect: existing.effect,
      }),
      visibility_scope: 'board_members',
      deep_link_uri: `/w/${workspaceId}/b/${boardId}?permissions=${targetUserId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_permission',
      entity_id: existing.id,
      action: 'deleted',
      payload: {
        workspace_id: workspaceId,
        board_id: boardId,
        user_id: targetUserId,
        permission_key: permissionKey,
      },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);
}
