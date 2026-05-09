// apps/worker/src/workspaces/workspace-invitation-service.ts

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { AccessScope } from '@new-trello/shared';
import { all, batch, one, run } from '../db/d1.js';
import { ApiError } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { sha256Hex } from '../utils/crypto.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

type InviteRole = 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest';

export interface WorkspaceInvitationView {
  id: string;
  workspace_id: string;
  email: string;
  role: InviteRole;
  access_scope: AccessScope;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invited_by: string | null;
  accepted_by: string | null;
  created_at: number;
  updated_at: number;
  expires_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
}

export async function createInvitationTokenHash(workspaceId: string, email: string, rawToken: string): Promise<string> {
  return sha256Hex(`${workspaceId}:${email}:${rawToken}`);
}

export async function listWorkspaceInvitations(
  db: D1Database,
  workspaceId: string,
  opts: { status?: 'pending' | 'accepted' | 'revoked' | 'expired'; limit?: number } = {},
): Promise<WorkspaceInvitationView[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const rows = opts.status
    ? await all<WorkspaceInvitationView>(
        db
          .prepare(
            `SELECT id, workspace_id, email, role, access_scope, status,
                    invited_by, accepted_by, created_at, updated_at,
                    expires_at, accepted_at, revoked_at
               FROM workspace_invitations
              WHERE workspace_id = ? AND status = ?
              ORDER BY created_at DESC
              LIMIT ?`,
          )
          .bind(workspaceId, opts.status, limit),
      )
    : await all<WorkspaceInvitationView>(
        db
          .prepare(
            `SELECT id, workspace_id, email, role, access_scope, status,
                    invited_by, accepted_by, created_at, updated_at,
                    expires_at, accepted_at, revoked_at
               FROM workspace_invitations
              WHERE workspace_id = ?
              ORDER BY created_at DESC
              LIMIT ?`,
          )
          .bind(workspaceId, limit),
      );
  return rows;
}

export interface CreateInvitationParams {
  db: D1Database;
  workspaceId: string;
  inviterId: string;
  inviterName: string | null;
  input: {
    id: string;
    email: string;
    role: InviteRole;
    access_scope: AccessScope;
    expires_in_days: number;
  };
}

export async function createWorkspaceInvitation(
  params: CreateInvitationParams,
): Promise<WorkspaceInvitationView> {
  const { db, workspaceId, inviterId, inviterName, input } = params;

  // Make sure the target email is not already an active member.
  const existingMember = await one<{ id: string }>(
    db
      .prepare(
        `SELECT wm.id FROM workspace_members wm
           INNER JOIN users u ON u.id = wm.user_id
          WHERE wm.workspace_id = ? AND u.email = ? AND wm.status = 'active'`,
      )
      .bind(workspaceId, input.email),
  );
  if (existingMember) {
    throw new ApiError(
      409,
      'CONFLICT',
      'User ini sudah menjadi anggota ruang kerja.',
    );
  }

  const pending = await one<WorkspaceInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, email, role, access_scope, status,
                invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM workspace_invitations
          WHERE workspace_id = ? AND email = ? AND status = 'pending'`,
      )
      .bind(workspaceId, input.email),
  );

  const now = nowMillis();
  const expiresAt = now + input.expires_in_days * 24 * 60 * 60 * 1000;

  if (pending) {
    // Refresh the existing row instead of duplicating.
    const rawToken = crypto.randomUUID();
    const tokenHash = await createInvitationTokenHash(workspaceId, input.email, rawToken);
    await batch(db, [
      db
        .prepare(
          `UPDATE workspace_invitations
              SET role = ?, access_scope = ?, expires_at = ?,
                  updated_at = ?, token_hash = ?, server_revision = server_revision + 1
            WHERE id = ? AND status = 'pending'`,
        )
        .bind(input.role, input.access_scope, expiresAt, now, tokenHash, pending.id),
      buildActivityLogInsert(db, {
        workspace_id: workspaceId,
        board_id: null,
        entity_type: 'invitation',
        entity_id: pending.id,
        actor_id: inviterId,
        action_type: 'invitation.sent',
        category: 'invitations',
        summary: `${inviterName ?? 'Pengguna'} memperbarui undangan untuk ${input.email}.`,
        metadata_json: JSON.stringify({
          scope: 'workspace', resend: true,
          role: input.role, access_scope: input.access_scope,
        }),
        visibility_scope: 'workspace_members',
      }),
      buildRealtimeOutboxInsert(db, {
        workspace_id: workspaceId,
        board_id: null,
        entity_type: 'workspace_invitation',
        entity_id: pending.id,
        action: 'updated',
        payload: {
          workspace_id: workspaceId,
          email: input.email,
          role: input.role,
          access_scope: input.access_scope,
        },
        actor_id: inviterId,
        actor_name: inviterName,
        server_revision: null,
      }),
    ]);
    return {
      ...pending,
      role: input.role,
      access_scope: input.access_scope,
      expires_at: expiresAt,
      updated_at: now,
    };
  }

  const rawToken = crypto.randomUUID();
  const tokenHash = await createInvitationTokenHash(workspaceId, input.email, rawToken);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO workspace_invitations (
           id, workspace_id, email, role, access_scope,
           token_hash, status, invited_by, expires_at,
           created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, 1)`,
      )
      .bind(
        input.id, workspaceId, input.email, input.role, input.access_scope,
        tokenHash, inviterId, expiresAt, now, now,
      ),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'invitation',
      entity_id: input.id,
      actor_id: inviterId,
      action_type: 'invitation.sent',
      category: 'invitations',
      summary: `${inviterName ?? 'Pengguna'} mengundang ${input.email} ke ruang kerja.`,
      metadata_json: JSON.stringify({
        scope: 'workspace',
        role: input.role,
        access_scope: input.access_scope,
      }),
      visibility_scope: 'workspace_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_invitation',
      entity_id: input.id,
      action: 'created',
      payload: {
        workspace_id: workspaceId,
        email: input.email,
        role: input.role,
        access_scope: input.access_scope,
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
    email: input.email,
    role: input.role,
    access_scope: input.access_scope,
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

export async function revokeWorkspaceInvitation(params: {
  db: D1Database;
  workspaceId: string;
  invitationId: string;
  userId: string;
  actorName: string | null;
}): Promise<WorkspaceInvitationView> {
  const { db, workspaceId, invitationId, userId, actorName } = params;

  const existing = await one<WorkspaceInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, email, role, access_scope, status,
                invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM workspace_invitations
          WHERE id = ? AND workspace_id = ?`,
      )
      .bind(invitationId, workspaceId),
  );
  if (!existing) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Undangan tidak ditemukan.');
  }
  if (existing.status !== 'pending') {
    throw new ApiError(409, 'CONFLICT', 'Undangan tidak dapat dicabut.');
  }
  const now = nowMillis();

  await batch(db, [
    db
      .prepare(
        `UPDATE workspace_invitations
            SET status = 'revoked', revoked_at = ?, revoked_by = ?,
                updated_at = ?, server_revision = server_revision + 1
          WHERE id = ? AND status = 'pending'`,
      )
      .bind(now, userId, now, invitationId),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'invitation',
      entity_id: invitationId,
      actor_id: userId,
      action_type: 'invitation.revoked',
      category: 'invitations',
      summary: `${actorName ?? 'Pengguna'} mencabut undangan untuk ${existing.email}.`,
      visibility_scope: 'workspace_members',
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace_invitation',
      entity_id: invitationId,
      action: 'deleted',
      payload: { workspace_id: workspaceId, email: existing.email },
      actor_id: userId,
      actor_name: actorName,
      server_revision: null,
    }),
  ]);

  return {
    ...existing,
    status: 'revoked',
    revoked_at: now,
    updated_at: now,
  };
}

export interface AcceptInvitationParams {
  db: D1Database;
  invitationId: string;
  userId: string;
  userEmail: string;   // normalized
  actorName: string | null;
}

export async function acceptWorkspaceInvitation(
  params: AcceptInvitationParams,
): Promise<{
  invitation: WorkspaceInvitationView;
  membership: {
    id: string; workspace_id: string; user_id: string;
    role: InviteRole; access_scope: AccessScope; status: 'active';
  };
}> {
  const { db, invitationId, userId, userEmail, actorName } = params;
  const now = nowMillis();

  const invitation = await one<WorkspaceInvitationView>(
    db
      .prepare(
        `SELECT id, workspace_id, email, role, access_scope, status,
                invited_by, accepted_by, created_at, updated_at,
                expires_at, accepted_at, revoked_at
           FROM workspace_invitations WHERE id = ?`,
      )
      .bind(invitationId),
  );
  if (!invitation) {
    throw new ApiError(404, 'UNAUTHORIZED', 'Undangan tidak ditemukan.');
  }
  if (invitation.status === 'revoked') {
    throw new ApiError(409, 'CONFLICT', 'Undangan sudah dicabut.');
  }
  if (invitation.status === 'accepted') {
    throw new ApiError(409, 'CONFLICT', 'Undangan sudah diterima sebelumnya.');
  }
  if (invitation.status === 'expired' || invitation.expires_at <= now) {
    // Normalise to expired in-place if crossing the boundary right now.
    if (invitation.status !== 'expired') {
      await run(
        db
          .prepare(
            `UPDATE workspace_invitations
                SET status = 'expired', updated_at = ?
              WHERE id = ? AND status = 'pending'`,
          )
          .bind(now, invitationId),
      );
    }
    throw new ApiError(409, 'CONFLICT', 'Undangan sudah kedaluwarsa.');
  }
  if (invitation.email !== userEmail) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Email login tidak cocok dengan email undangan.',
    );
  }

  const stmts: D1PreparedStatement[] = [];
  const existingMembership = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status <> 'removed'`,
      )
      .bind(invitation.workspace_id, userId),
  );

  const membershipId = existingMembership?.id ?? createId();
  if (!existingMembership) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO workspace_members (
             id, workspace_id, user_id, role, access_scope,
             status, joined_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        )
        .bind(
          membershipId,
          invitation.workspace_id,
          userId,
          invitation.role,
          invitation.access_scope,
          now, now, now,
        ),
      buildActivityLogInsert(db, {
        workspace_id: invitation.workspace_id,
        board_id: null,
        entity_type: 'workspace_member',
        entity_id: userId,
        actor_id: userId,
        action_type: 'workspace.member.added',
        category: 'invitations',
        summary: `${actorName ?? 'Pengguna'} menerima undangan ruang kerja.`,
        after_json: JSON.stringify({
          role: invitation.role,
          access_scope: invitation.access_scope,
        }),
        visibility_scope: 'workspace_members',
      }),
      buildRealtimeOutboxInsert(db, {
        workspace_id: invitation.workspace_id,
        board_id: null,
        entity_type: 'workspace_member',
        entity_id: userId,
        action: 'created',
        payload: {
          workspace_id: invitation.workspace_id,
          user_id: userId,
          role: invitation.role,
          access_scope: invitation.access_scope,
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
        `UPDATE workspace_invitations
            SET status = 'accepted', accepted_by = ?, accepted_at = ?,
                updated_at = ?, server_revision = server_revision + 1
          WHERE id = ? AND status = 'pending'`,
      )
      .bind(userId, now, now, invitationId),
    buildActivityLogInsert(db, {
      workspace_id: invitation.workspace_id,
      board_id: null,
      entity_type: 'invitation',
      entity_id: invitationId,
      actor_id: userId,
      action_type: 'invitation.accepted',
      category: 'invitations',
      summary: `${actorName ?? 'Pengguna'} menerima undangan ruang kerja.`,
      metadata_json: JSON.stringify({ scope: 'workspace' }),
      visibility_scope: 'workspace_members',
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
    membership: {
      id: membershipId,
      workspace_id: invitation.workspace_id,
      user_id: userId,
      role: invitation.role,
      access_scope: invitation.access_scope,
      status: 'active',
    },
  };
}
