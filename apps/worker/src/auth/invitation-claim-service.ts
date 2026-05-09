// apps/worker/src/auth/invitation-claim-service.ts
//
// Login-time invitation claiming. We never require a raw token here:
//   * user has already authenticated with Firebase (email proven).
//   * email matches a pending invitation addressed to that email.
//   * invitation is still valid (status='pending' AND now < expires_at).
//
// Idempotency is enforced by (a) UNIQUE partial indexes on
// workspace_members(workspace_id,user_id)/board_members(board_id,user_id) for
// active rows, and (b) WHERE status='pending' on the UPDATE to the
// invitation row so double-acceptance becomes a no-op.

import type { D1Database } from '@cloudflare/workers-types';
import { all, batch, run } from '../db/d1.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

export interface ClaimInput {
  userId: string;
  userEmail: string;
  actorName: string | null;
}

export interface ClaimResult {
  workspace: number;
  board: number;
  expired: number;
}

interface PendingWorkspaceInvite {
  id: string;
  workspace_id: string;
  email: string;
  role: string;
  access_scope: string;
  expires_at: number;
}

interface PendingBoardInvite {
  id: string;
  workspace_id: string;
  board_id: string;
  email: string;
  role: string;
  permissions_json: string | null;
  expires_at: number;
}

/**
 * Mark any pending invitations past their expires_at as 'expired'. Called at
 * the top of claim flows so the user does not accept something that already
 * lapsed. Safe to call concurrently (WHERE status='pending' protects us).
 */
export async function expireOldInvitationsForEmail(
  db: D1Database,
  email: string,
  now: number,
): Promise<number> {
  let total = 0;
  await run(
    db
      .prepare(
        `UPDATE workspace_invitations
            SET status = 'expired', updated_at = ?
          WHERE email = ? AND status = 'pending' AND expires_at < ?`,
      )
      .bind(now, email, now),
  );
  await run(
    db
      .prepare(
        `UPDATE board_invitations
            SET status = 'expired', updated_at = ?
          WHERE email = ? AND status = 'pending' AND expires_at < ?`,
      )
      .bind(now, email, now),
  );
  // We do not use D1's rows-affected here because the Workers types do not
  // surface it uniformly; callers that care can re-query. Returning 0 keeps
  // the caller honest about what it does/doesn't know.
  return total;
}

export async function claimWorkspaceInvitations(
  db: D1Database,
  input: ClaimInput,
  now: number,
): Promise<number> {
  const rows = await all<PendingWorkspaceInvite>(
    db
      .prepare(
        `SELECT id, workspace_id, email, role, access_scope, expires_at
           FROM workspace_invitations
          WHERE email = ?
            AND status = 'pending'
            AND expires_at > ?`,
      )
      .bind(input.userEmail, now),
  );

  let accepted = 0;
  for (const invite of rows) {
    // Check if an active membership already exists. If so, we still mark the
    // invitation accepted so the pending list shrinks, but we don't insert a
    // duplicate workspace_members row.
    const existing = await db
      .prepare(
        `SELECT id FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invite.workspace_id, input.userId)
      .first<{ id: string }>();

    const stmts = [] as ReturnType<typeof db.prepare>[];

    if (!existing) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO workspace_members (
               id, workspace_id, user_id, role, access_scope,
               status, joined_at, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
          )
          .bind(
            createId(),
            invite.workspace_id,
            input.userId,
            invite.role,
            invite.access_scope,
            now,
            now,
            now,
          ),
      );

      stmts.push(
        buildActivityLogInsert(db, {
          workspace_id: invite.workspace_id,
          board_id: null,
          entity_type: 'workspace_member',
          entity_id: input.userId,
          actor_id: input.userId,
          action_type: 'workspace.member.added',
          category: 'invitations',
          summary: `${input.actorName ?? 'Pengguna'} menerima undangan ruang kerja.`,
          after_json: JSON.stringify({
            role: invite.role,
            access_scope: invite.access_scope,
          }),
          visibility_scope: 'workspace_members',
        }),
      );

      stmts.push(
        buildRealtimeOutboxInsert(db, {
          workspace_id: invite.workspace_id,
          board_id: null,
          entity_type: 'workspace_member',
          entity_id: input.userId,
          action: 'created',
          payload: {
            role: invite.role,
            access_scope: invite.access_scope,
          },
          after: {
            user_id: input.userId,
            workspace_id: invite.workspace_id,
            role: invite.role,
            access_scope: invite.access_scope,
          },
          actor_id: input.userId,
          actor_name: input.actorName,
          server_revision: 1,
        }),
      );
    }

    // WHERE status='pending' ensures concurrent claimers are idempotent.
    stmts.push(
      db
        .prepare(
          `UPDATE workspace_invitations
              SET status = 'accepted',
                  accepted_by = ?,
                  accepted_at = ?,
                  updated_at = ?
            WHERE id = ? AND status = 'pending'`,
        )
        .bind(input.userId, now, now, invite.id),
    );

    stmts.push(
      buildActivityLogInsert(db, {
        workspace_id: invite.workspace_id,
        board_id: null,
        entity_type: 'invitation',
        entity_id: invite.id,
        actor_id: input.userId,
        action_type: 'invitation.accepted',
        category: 'invitations',
        summary: `${input.actorName ?? 'Pengguna'} menerima undangan ruang kerja.`,
        metadata_json: JSON.stringify({ scope: 'workspace' }),
        visibility_scope: 'workspace_members',
      }),
    );

    await batch(db, stmts);
    accepted += 1;
  }

  return accepted;
}

export async function claimBoardInvitations(
  db: D1Database,
  input: ClaimInput,
  now: number,
): Promise<number> {
  const rows = await all<PendingBoardInvite>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, email, role, permissions_json, expires_at
           FROM board_invitations
          WHERE email = ?
            AND status = 'pending'
            AND expires_at > ?`,
      )
      .bind(input.userEmail, now),
  );

  let accepted = 0;
  for (const invite of rows) {
    const stmts = [] as ReturnType<typeof db.prepare>[];

    // Ensure a workspace membership exists (limited_guest + assigned_boards_only).
    const wsMember = await db
      .prepare(
        `SELECT id, role, access_scope FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invite.workspace_id, input.userId)
      .first<{ id: string; role: string; access_scope: string }>();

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
            createId(),
            invite.workspace_id,
            input.userId,
            now,
            now,
            now,
          ),
      );

      stmts.push(
        buildActivityLogInsert(db, {
          workspace_id: invite.workspace_id,
          board_id: invite.board_id,
          entity_type: 'workspace_member',
          entity_id: input.userId,
          actor_id: input.userId,
          action_type: 'workspace.member.added',
          category: 'invitations',
          summary: `${input.actorName ?? 'Pengguna'} bergabung sebagai Tamu Terbatas untuk papan ini.`,
          after_json: JSON.stringify({
            role: 'limited_guest',
            access_scope: 'assigned_boards_only',
          }),
          visibility_scope: 'workspace_members',
        }),
      );
    }

    // Insert board membership if not present.
    const bmExisting = await db
      .prepare(
        `SELECT id FROM board_members
          WHERE board_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invite.board_id, input.userId)
      .first<{ id: string }>();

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
            createId(),
            invite.board_id,
            input.userId,
            invite.role,
            invite.permissions_json,
            now,
            now,
            now,
          ),
      );

      stmts.push(
        buildActivityLogInsert(db, {
          workspace_id: invite.workspace_id,
          board_id: invite.board_id,
          entity_type: 'board_member',
          entity_id: input.userId,
          actor_id: input.userId,
          action_type: 'board.member.added',
          category: 'invitations',
          summary: `${input.actorName ?? 'Pengguna'} menerima undangan papan.`,
          after_json: JSON.stringify({ role: invite.role }),
          visibility_scope: 'board_members',
        }),
      );

      stmts.push(
        buildRealtimeOutboxInsert(db, {
          workspace_id: invite.workspace_id,
          board_id: invite.board_id,
          entity_type: 'board_member',
          entity_id: input.userId,
          action: 'created',
          payload: { role: invite.role },
          after: {
            user_id: input.userId,
            board_id: invite.board_id,
            role: invite.role,
          },
          actor_id: input.userId,
          actor_name: input.actorName,
          server_revision: 1,
        }),
      );
    }

    stmts.push(
      db
        .prepare(
          `UPDATE board_invitations
              SET status = 'accepted',
                  accepted_by = ?,
                  accepted_at = ?,
                  updated_at = ?
            WHERE id = ? AND status = 'pending'`,
        )
        .bind(input.userId, now, now, invite.id),
    );

    stmts.push(
      buildActivityLogInsert(db, {
        workspace_id: invite.workspace_id,
        board_id: invite.board_id,
        entity_type: 'invitation',
        entity_id: invite.id,
        actor_id: input.userId,
        action_type: 'invitation.accepted',
        category: 'invitations',
        summary: `${input.actorName ?? 'Pengguna'} menerima undangan papan.`,
        metadata_json: JSON.stringify({ scope: 'board' }),
        visibility_scope: 'board_members',
      }),
    );

    await batch(db, stmts);
    accepted += 1;
  }

  return accepted;
}

export async function claimAllInvitations(
  db: D1Database,
  input: ClaimInput,
): Promise<ClaimResult> {
  const now = nowMillis();
  await expireOldInvitationsForEmail(db, input.userEmail, now);
  const workspace = await claimWorkspaceInvitations(db, input, now);
  const board = await claimBoardInvitations(db, input, now);
  return { workspace, board, expired: 0 };
}

export async function countPendingInvitations(
  db: D1Database,
  email: string,
  now: number,
): Promise<{ workspace: number; board: number }> {
  const ws = await db
    .prepare(
      `SELECT COUNT(*) AS c FROM workspace_invitations
        WHERE email = ? AND status = 'pending' AND expires_at > ?`,
    )
    .bind(email, now)
    .first<{ c: number }>();
  const bd = await db
    .prepare(
      `SELECT COUNT(*) AS c FROM board_invitations
        WHERE email = ? AND status = 'pending' AND expires_at > ?`,
    )
    .bind(email, now)
    .first<{ c: number }>();
  return { workspace: ws?.c ?? 0, board: bd?.c ?? 0 };
}
