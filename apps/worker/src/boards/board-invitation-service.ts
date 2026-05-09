// apps/worker/src/boards/board-invitation-service.ts

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { BoardRole } from '@new-trello/shared';
import { all, batch, one, run } from '../db/d1.js';
import { ApiError } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { sha256Hex } from '../utils/crypto.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

export interface BoardInvitationView {
  id: string;
  workspace_id: string;
  board_id: string;
  email: string;
  role: BoardRole;
  permissions_json: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invited_by: string | null;
  accepted_by: string | null;
  created_at: number;
  updated_at: number;
  expires_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
}

export async function createBoardInvitationTokenHash(
  boardId: string, email: string, rawToken: string,
): Promise<string> {
  return sha256Hex(`board:${boardId}:${email}:${rawToken}`);
}

export async function listBoardInvitations(
  db: D1Database,
  boardId: string,
  opts: { status?: 'pending' | 'accepted' | 'revoked' | 'expired'; limit?: number } = {},
): Promise<BoardInvitationView[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const rows = opts.status
    ? await all<BoardInvitationView>(
        db
          .prepare(
            `SELECT id, workspace_id, board_id, email, role, permissions_json,
                    status, invited_by, accepted_by, created_at, updated_at,
                    expires_at, accepted_at, revoked_at
               FROM board_invitations
              WHERE board_id = ? AND status = ?
              ORDER BY created_at DESC LIMIT ?`,
          )
          .bind(boardId, opts.status, limit),
      )
    : await all<BoardInvitationView>(
        db
          .prepare(
            `SELECT id, workspace_id, board_id, email, role, permissions_json,
                    status, invited_by, accepted_by, created_at, updated_at,
                    expires_at, accepted_at, revoked_at
               FROM board_invitations
              WHERE board_id = ?
              ORDER BY created_at DESC LIMIT ?`,
          )
          .bind(boardId, limit),
      );
  return rows;
}

export interface CreateBoardInvitationParams {
  db: D1Database;
  workspaceId: string;
  boardId: string;
  boardName: string;
  inviterId: string;
  inviterName: string | null;
  input: {
    id: string;
    email: string;
    role: BoardRole;
    permissions_json: string | null;
    expires_in_days: number;
  };
}

export async function createBoardInvitation(
  params: CreateBoardInvitationParams,
): Promise<BoardInvitationView> {
  const { db, workspaceId, boardId, boardName, inviterId, inviterName, input } = params;

  const existingMember = await one<{ id: string }>(
    db
      .prepare(
        `SELECT bm.id FROM board_members bm
           INNER JOIN users u ON u.id = bm.user_id
          WHERE bm.board_id = ? AND u.email = ? AND bm.status = 'active'`,
      )
      .bind(boardId, input.email),
  );
  if (existingMember) {
    throw new ApiError(409, 'CONFLICT', 'User ini sudah menjadi anggota papan.');
  }

  const pending = await one<BoardInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, email, role, permissions_json,
                status, invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM board_invitations
          WHERE board_id = ? AND email = ? AND status = 'pending'`,
      )
      .bind(boardId, input.email),
  );

  const now = nowMillis();
  const expiresAt = now + input.expires_in_days * 24 * 60 * 60 * 1000;

  if (pending) {
    const rawToken = crypto.randomUUID();
    const tokenHash = await createBoardInvitationTokenHash(
      boardId, input.email, rawToken,
    );
    await batch(db, [
      db
        .prepare(
          `UPDATE board_invitations
              SET role = ?, permissions_json = ?, expires_at = ?,
                  updated_at = ?, token_hash = ?,
                  server_revision = server_revision + 1
            WHERE id = ? AND status = 'pending'`,
        )
        .bind(
          input.role, input.permissions_json, expiresAt, now, tokenHash, pending.id,
        ),
      buildActivityLogInsert(db, {
        workspace_id: workspaceId,
        board_id: boardId,
        entity_type: 'board_invitation',
        entity_id: pending.id,
        actor_id: inviterId,
        action_type: 'board.invitation.sent',
        category: 'invitations',
        summary: `${inviterName ?? 'Pengguna'} memperbarui undangan papan ${boardName} untuk ${input.email}.`,
        metadata_json: JSON.stringify({
          scope: 'board', resend: true,
          role: input.role,
        }),
        visibility_scope: 'board_members',
      }),
      buildRealtimeOutboxInsert(db, {
        workspace_id: workspaceId,
        board_id: boardId,
        entity_type: 'board_invitation',
        entity_id: pending.id,
        action: 'updated',
        payload: {
          workspace_id: workspaceId, board_id: boardId,
          email: input.email, role: input.role,
        },
        actor_id: inviterId,
        actor_name: inviterName,
        server_revision: null,
      }),
    ]);
    return {
      ...pending,
      role: input.role,
      permissions_json: input.permissions_json,
      expires_at: expiresAt,
      updated_at: now,
    };
  }

  const rawToken = crypto.randomUUID();
  const tokenHash = await createBoardInvitationTokenHash(boardId, input.email, rawToken);
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO board_invitations (
           id, workspace_id, board_id, email, role, permissions_json,
           token_hash, status, invited_by, expires_at,
           created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, 1)`,
      )
      .bind(
        input.id, workspaceId, boardId, input.email, input.role,
        input.permissions_json, tokenHash, inviterId, expiresAt, now, now,
      ),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_invitation',
      entity_id: input.id,
      actor_id: inviterId,
      action_type: 'board.invitation.sent',
      category: 'invitations',
      summary: `${inviterName ?? 'Pengguna'} mengundang ${input.email} ke papan ${boardName}.`,
      metadata_json: JSON.stringify({
        scope: 'board', role: input.role,
      }),
      visibility_scope: 'board_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_invitation',
      entity_id: input.id,
      action: 'created',
      payload: {
        workspace_id: workspaceId, board_id: boardId,
        email: input.email, role: input.role,
      },
      actor_id: inviterId,
      actor_name: inviterName,
      server_revision: 1,
    }),
  ];
  await batch(db, stmts);

  return {
    id: input.id,
    workspace_id: workspaceId,
    board_id: boardId,
    email: input.email,
    role: input.role,
    permissions_json: input.permissions_json,
    status: 'pending',
    invited_by: inviterId,
    accepted_by: null,
    created_at: now,
    updated_at: now,
    expires_at: expiresAt,
    accepted_at: null,
    revoked_at: null,
  };
}

export async function revokeBoardInvitation(params: {
  db: D1Database;
  workspaceId: string;
  boardId: string;
  invitationId: string;
  userId: string;
  actorName: string | null;
}): Promise<BoardInvitationView> {
  const { db, workspaceId, boardId, invitationId, userId, actorName } = params;
  const existing = await one<BoardInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, email, role, permissions_json,
                status, invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM board_invitations WHERE id = ? AND board_id = ?`,
      )
      .bind(invitationId, boardId),
  );
  if (!existing) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Undangan papan tidak ditemukan.');
  }
  if (existing.status !== 'pending') {
    throw new ApiError(409, 'CONFLICT', 'Undangan papan tidak dapat dicabut.');
  }
  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE board_invitations
            SET status = 'revoked', revoked_at = ?, revoked_by = ?,
                updated_at = ?, server_revision = server_revision + 1
          WHERE id = ? AND status = 'pending'`,
      )
      .bind(now, userId, now, invitationId),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_invitation',
      entity_id: invitationId,
      actor_id: userId,
      action_type: 'board.invitation.revoked',
      category: 'invitations',
      summary: `${actorName ?? 'Pengguna'} mencabut undangan papan untuk ${existing.email}.`,
      visibility_scope: 'board_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: boardId,
      entity_type: 'board_invitation',
      entity_id: invitationId,
      action: 'deleted',
      payload: { workspace_id: workspaceId, board_id: boardId, email: existing.email },
      actor_id: userId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);
  return { ...existing, status: 'revoked', revoked_at: now, updated_at: now };
}

export interface AcceptBoardInvitationParams {
  db: D1Database;
  invitationId: string;
  userId: string;
  userEmail: string;
  actorName: string | null;
}

export async function acceptBoardInvitation(
  params: AcceptBoardInvitationParams,
): Promise<{
  invitation: BoardInvitationView;
  board_membership: {
    id: string; board_id: string; user_id: string; role: BoardRole;
    permissions_json: string | null; status: 'active';
  };
  workspace_membership_created: boolean;
  workspace_id: string;
}> {
  const { db, invitationId, userId, userEmail, actorName } = params;
  const now = nowMillis();

  const invitation = await one<BoardInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, email, role, permissions_json,
                status, invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM board_invitations WHERE id = ?`,
      )
      .bind(invitationId),
  );
  if (!invitation) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Undangan papan tidak ditemukan.');
  }
  if (invitation.status === 'revoked') {
    throw new ApiError(409, 'CONFLICT', 'Undangan papan sudah dicabut.');
  }
  if (invitation.status === 'accepted') {
    throw new ApiError(409, 'CONFLICT', 'Undangan papan sudah diterima sebelumnya.');
  }
  if (invitation.status === 'expired' || invitation.expires_at <= now) {
    if (invitation.status !== 'expired') {
      await run(
        db
          .prepare(
            `UPDATE board_invitations
                SET status = 'expired', updated_at = ?
              WHERE id = ? AND status = 'pending'`,
          )
          .bind(now, invitationId),
      );
    }
    throw new ApiError(409, 'CONFLICT', 'Undangan papan sudah kedaluwarsa.');
  }
  if (invitation.email !== userEmail) {
    throw new ApiError(403, 'FORBIDDEN', 'Email login tidak cocok dengan email undangan.');
  }

  const board = await one<{ id: string; name: string; deleted_at: number | null; archived_at: number | null }>(
    db
      .prepare(
        `SELECT id, name, deleted_at, archived_at FROM boards WHERE id = ?`,
      )
      .bind(invitation.board_id),
  );
  if (!board || board.deleted_at !== null) {
    throw new ApiError(409, 'CONFLICT', 'Papan tidak ditemukan atau sudah tidak aktif.');
  }

  const stmts: D1PreparedStatement[] = [];

  // Workspace membership: create limited_guest if none.
  const wsMember = await one<{ id: string; role: string; access_scope: string }>(
    db
      .prepare(
        `SELECT id, role, access_scope FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invitation.workspace_id, userId),
  );
  const workspace_membership_created = !wsMember;
  if (!wsMember) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO workspace_members (
             id, workspace_id, user_id, role, access_scope,
             status, joined_at, created_at, updated_at
           ) VALUES (?, ?, ?, 'limited_guest', 'assigned_boards_only',
                     'active', ?, ?, ?)`,
        )
        .bind(
          createId(), invitation.workspace_id, userId, now, now, now,
        ),
      buildActivityLogInsert(db, {
        workspace_id: invitation.workspace_id,
        board_id: invitation.board_id,
        entity_type: 'workspace_member',
        entity_id: userId,
        actor_id: userId,
        action_type: 'workspace.member.added',
        category: 'invitations',
        summary: `${actorName ?? 'Pengguna'} bergabung sebagai Tamu Terbatas untuk papan ini.`,
        after_json: JSON.stringify({
          role: 'limited_guest', access_scope: 'assigned_boards_only',
        }),
        visibility_scope: 'workspace_members',
      }),
    );
  }

  // Board membership: idempotent insert.
  const bmExisting = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM board_members
          WHERE board_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invitation.board_id, userId),
  );
  const boardMembershipId = bmExisting?.id ?? createId();
  if (!bmExisting) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO board_members (
             id, board_id, user_id, role, permissions_json,
             status, joined_at, created_at, updated_at, server_revision
           ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, 1)`,
        )
        .bind(
          boardMembershipId, invitation.board_id, userId, invitation.role,
          invitation.permissions_json, now, now, now,
        ),
      buildActivityLogInsert(db, {
        workspace_id: invitation.workspace_id,
        board_id: invitation.board_id,
        entity_type: 'board_member',
        entity_id: userId,
        actor_id: userId,
        action_type: 'board.member.added',
        category: 'invitations',
        summary: `${actorName ?? 'Pengguna'} menerima undangan papan ${board.name}.`,
        after_json: JSON.stringify({ role: invitation.role }),
        visibility_scope: 'board_members',
      }),
      buildRealtimeOutboxInsert(db, {
        workspace_id: invitation.workspace_id,
        board_id: invitation.board_id,
        entity_type: 'board_member',
        entity_id: userId,
        action: 'created',
        payload: {
          workspace_id: invitation.workspace_id,
          board_id: invitation.board_id,
          user_id: userId,
          role: invitation.role,
        },
        actor_id: userId,
        actor_name: actorName,
        server_revision: 1,
      }),
    );
  }

  stmts.push(
    db
      .prepare(
        `UPDATE board_invitations
            SET status = 'accepted', accepted_by = ?, accepted_at = ?,
                updated_at = ?, server_revision = server_revision + 1
          WHERE id = ? AND status = 'pending'`,
      )
      .bind(userId, now, now, invitationId),
    buildActivityLogInsert(db, {
      workspace_id: invitation.workspace_id,
      board_id: invitation.board_id,
      entity_type: 'board_invitation',
      entity_id: invitationId,
      actor_id: userId,
      action_type: 'board.invitation.accepted',
      category: 'invitations',
      summary: `${actorName ?? 'Pengguna'} menerima undangan papan ${board.name}.`,
      metadata_json: JSON.stringify({ scope: 'board' }),
      visibility_scope: 'board_members',
    }),
  );

  await batch(db, stmts);

  return {
    invitation: {
      ...invitation,
      status: 'accepted',
      accepted_by: userId,
      accepted_at: now,
      updated_at: now,
    },
    board_membership: {
      id: boardMembershipId,
      board_id: invitation.board_id,
      user_id: userId,
      role: invitation.role,
      permissions_json: invitation.permissions_json,
      status: 'active',
    },
    workspace_membership_created,
    workspace_id: invitation.workspace_id,
  };
}
