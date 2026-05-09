// apps/worker/src/workspaces/workspace-member-service.ts

import type { D1Database } from '@cloudflare/workers-types';
import type { AccessScope, WorkspaceRole } from '@new-trello/shared';
import { all, batch, one } from '../db/d1.js';
import { ApiError } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';

export interface WorkspaceMemberView {
  id: string;
  workspace_id: string;
  user_id: string;
  display_name: string | null;
  email: string;
  photo_url: string | null;
  role: WorkspaceRole;
  access_scope: AccessScope;
  status: 'active' | 'suspended' | 'removed';
  joined_at: number;
}

export async function listWorkspaceMembers(
  db: D1Database,
  workspaceId: string,
  opts: { includeRemoved?: boolean } = {},
): Promise<WorkspaceMemberView[]> {
  const rows = await all<WorkspaceMemberView>(
    db
      .prepare(
        `SELECT wm.id, wm.workspace_id, wm.user_id,
                u.display_name, u.email, u.photo_url,
                wm.role, wm.access_scope, wm.status, wm.joined_at
           FROM workspace_members wm
           INNER JOIN users u ON u.id = wm.user_id
          WHERE wm.workspace_id = ?
            AND (? = 1 OR wm.status <> 'removed')
          ORDER BY u.display_name COLLATE NOCASE ASC`,
      )
      .bind(workspaceId, opts.includeRemoved ? 1 : 0),
  );
  return rows;
}

async function countActiveOwners(
  db: D1Database,
  workspaceId: string,
  excludeUserId?: string,
): Promise<number> {
  const row = await one<{ c: number }>(
    excludeUserId
      ? db
          .prepare(
            `SELECT COUNT(*) AS c FROM workspace_members
              WHERE workspace_id = ? AND role = 'owner' AND status = 'active'
                AND user_id <> ?`,
          )
          .bind(workspaceId, excludeUserId)
      : db
          .prepare(
            `SELECT COUNT(*) AS c FROM workspace_members
              WHERE workspace_id = ? AND role = 'owner' AND status = 'active'`,
          )
          .bind(workspaceId),
  );
  return row?.c ?? 0;
}

export async function ensureAtLeastOneOwner(
  db: D1Database,
  workspaceId: string,
  excludeUserId?: string,
): Promise<void> {
  const owners = await countActiveOwners(db, workspaceId, excludeUserId);
  if (owners === 0) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Ruang kerja harus memiliki minimal satu pemilik.',
    );
  }
}

export interface UpdateMemberParams {
  db: D1Database;
  workspaceId: string;
  targetUserId: string;
  actorUserId: string;
  actorRole: WorkspaceRole;
  actorName: string | null;
  role: WorkspaceRole;
  access_scope: AccessScope;
}

export async function updateWorkspaceMember(
  params: UpdateMemberParams,
): Promise<WorkspaceMemberView> {
  const {
    db, workspaceId, targetUserId, actorUserId, actorRole, actorName,
    role: nextRole, access_scope: nextScope,
  } = params;

  const existing = await one<{
    id: string; role: WorkspaceRole; access_scope: AccessScope; status: string;
  }>(
    db
      .prepare(
        `SELECT id, role, access_scope, status FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(workspaceId, targetUserId),
  );
  if (!existing) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Anggota tidak ditemukan.');
  }

  // Non-owner actors cannot modify owner rows.
  if (existing.role === 'owner' && actorRole !== 'owner') {
    throw new ApiError(403, 'FORBIDDEN', 'Hanya Pemilik yang boleh mengubah Pemilik lain.');
  }

  // Changing owner-target to a non-owner role must not remove the last owner.
  if (existing.role === 'owner' && nextRole !== 'owner') {
    await ensureAtLeastOneOwner(db, workspaceId, targetUserId);
  }

  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE workspace_members
            SET role = ?, access_scope = ?, updated_at = ?
          WHERE id = ?`,
      )
      .bind(nextRole, nextScope, now, existing.id),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_member',
      entity_id: targetUserId,
      actor_id: actorUserId,
      action_type: 'workspace.member.role_changed',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} mengubah peran anggota menjadi ${nextRole}.`,
      before_json: JSON.stringify({
        role: existing.role, access_scope: existing.access_scope,
      }),
      after_json: JSON.stringify({ role: nextRole, access_scope: nextScope }),
      visibility_scope: 'workspace_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_member',
      entity_id: existing.id,
      action: 'updated',
      payload: {
        workspace_id: workspaceId,
        user_id: targetUserId,
        role: nextRole,
        access_scope: nextScope,
      },
      before: { role: existing.role, access_scope: existing.access_scope },
      after: { role: nextRole, access_scope: nextScope },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);

  const fresh = await one<WorkspaceMemberView>(
    db
      .prepare(
        `SELECT wm.id, wm.workspace_id, wm.user_id,
                u.display_name, u.email, u.photo_url,
                wm.role, wm.access_scope, wm.status, wm.joined_at
           FROM workspace_members wm
           INNER JOIN users u ON u.id = wm.user_id
          WHERE wm.id = ?`,
      )
      .bind(existing.id),
  );
  if (!fresh) throw new ApiError(500, 'INTERNAL_ERROR', 'Terjadi kesalahan internal.');
  return fresh;
}

export interface RemoveMemberParams {
  db: D1Database;
  workspaceId: string;
  targetUserId: string;
  actorUserId: string;
  actorRole: WorkspaceRole;
  actorName: string | null;
}

export async function removeWorkspaceMember(
  params: RemoveMemberParams,
): Promise<void> {
  const { db, workspaceId, targetUserId, actorUserId, actorRole, actorName } = params;

  const existing = await one<{ id: string; role: WorkspaceRole }>(
    db
      .prepare(
        `SELECT id, role FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(workspaceId, targetUserId),
  );
  if (!existing) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Anggota tidak ditemukan.');
  }
  if (existing.role === 'owner' && actorRole !== 'owner') {
    throw new ApiError(403, 'FORBIDDEN', 'Hanya Pemilik yang boleh menghapus Pemilik lain.');
  }
  if (existing.role === 'owner') {
    await ensureAtLeastOneOwner(db, workspaceId, targetUserId);
  }

  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE workspace_members
            SET status = 'removed', updated_at = ?
          WHERE id = ?`,
      )
      .bind(now, existing.id),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_member',
      entity_id: targetUserId,
      actor_id: actorUserId,
      action_type: 'workspace.member.removed',
      category: 'permissions',
      summary: `${actorName ?? 'Pengguna'} menghapus anggota dari ruang kerja.`,
      before_json: JSON.stringify({ role: existing.role }),
      visibility_scope: 'workspace_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_member',
      entity_id: existing.id,
      action: 'deleted',
      payload: {
        workspace_id: workspaceId,
        user_id: targetUserId,
      },
      actor_id: actorUserId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);
}
