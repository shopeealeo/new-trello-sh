// apps/worker/src/auth/session-service.ts
//
// The heart of Tahap 5: decides who may have a session, upserts the users row,
// claims any pending invitations addressed to this Google account, and returns
// the dashboard payload. All SQL is prepared-statement based.

import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { batch, one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { claimAllInvitations, countPendingInvitations } from './invitation-claim-service.js';
import {
  getVisibleBoards,
  getVisibleWorkspaces,
  type VisibleBoard,
  type VisibleWorkspace,
} from './visibility-service.js';
import type { VerifiedFirebaseUser } from './firebase-token.js';

export interface SessionUser {
  id: string;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  provider: 'google';
  status: 'active' | 'suspended' | 'deleted';
}

export interface SessionPayload {
  user: SessionUser;
  is_master_account: boolean;
  can_create_workspace: boolean;
  visible_workspaces: VisibleWorkspace[];
  visible_boards: VisibleBoard[];
  pending_invitations: { workspace: number; board: number };
  claimed_invitations: { workspace: number; board: number };
}

interface UserRow {
  id: string;
  firebase_uid: string | null;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  provider: string;
  status: 'active' | 'suspended' | 'deleted';
  last_login_at: number | null;
  created_at: number;
  updated_at: number;
}

interface EligibilityFlags {
  isMasterActive: boolean;
  hasActiveWorkspaceMembership: boolean;
  hasActiveBoardMembership: boolean;
  hasPendingWorkspaceInvite: boolean;
  hasPendingBoardInvite: boolean;
}

async function loadEligibility(
  db: D1Database,
  email: string,
  userId: string | null,
  now: number,
): Promise<EligibilityFlags> {
  const master = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM master_accounts
          WHERE email = ? AND status = 'active' AND revoked_at IS NULL`,
      )
      .bind(email),
  );

  const ws = userId
    ? await one<{ id: string }>(
        db
          .prepare(
            `SELECT id FROM workspace_members
              WHERE user_id = ? AND status = 'active' LIMIT 1`,
          )
          .bind(userId),
      )
    : null;

  const bd = userId
    ? await one<{ id: string }>(
        db
          .prepare(
            `SELECT id FROM board_members
              WHERE user_id = ? AND status = 'active' LIMIT 1`,
          )
          .bind(userId),
      )
    : null;

  const pendingWs = await one<{ c: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM workspace_invitations
          WHERE email = ? AND status = 'pending' AND expires_at > ?`,
      )
      .bind(email, now),
  );

  const pendingBd = await one<{ c: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM board_invitations
          WHERE email = ? AND status = 'pending' AND expires_at > ?`,
      )
      .bind(email, now),
  );

  return {
    isMasterActive: master !== null,
    hasActiveWorkspaceMembership: ws !== null,
    hasActiveBoardMembership: bd !== null,
    hasPendingWorkspaceInvite: (pendingWs?.c ?? 0) > 0,
    hasPendingBoardInvite: (pendingBd?.c ?? 0) > 0,
  };
}

async function findUser(
  db: D1Database,
  firebaseUid: string,
  email: string,
): Promise<UserRow | null> {
  // Prefer firebase_uid match (same device), fallback to email for the edge
  // case where an older record exists without firebase_uid linked.
  const byUid = await one<UserRow>(
    db
      .prepare(
        `SELECT id, firebase_uid, email, display_name, photo_url,
                provider, status, last_login_at, created_at, updated_at
           FROM users WHERE firebase_uid = ?`,
      )
      .bind(firebaseUid),
  );
  if (byUid) return byUid;

  const byEmail = await one<UserRow>(
    db
      .prepare(
        `SELECT id, firebase_uid, email, display_name, photo_url,
                provider, status, last_login_at, created_at, updated_at
           FROM users WHERE email = ?`,
      )
      .bind(email),
  );
  return byEmail;
}

async function upsertUser(
  db: D1Database,
  token: VerifiedFirebaseUser,
  now: number,
): Promise<{ user: UserRow; created: boolean }> {
  const existing = await findUser(db, token.firebaseUid, token.email);

  if (existing) {
    if (existing.status !== 'active') {
      throw Errors.forbidden('Akun Anda dinonaktifkan. Hubungi administrator.');
    }

    // Conflict safeguard: the same email is linked to a different firebase_uid.
    // We refuse to silently re-link an existing account to a new Google UID.
    if (
      existing.firebase_uid &&
      existing.firebase_uid !== token.firebaseUid
    ) {
      throw Errors.conflict(
        'Akun sudah terhubung ke perangkat Google lain. Hubungi administrator.',
      );
    }

    const stmts = [
      db
        .prepare(
          `UPDATE users
              SET firebase_uid  = COALESCE(firebase_uid, ?),
                  email         = ?,
                  display_name  = COALESCE(display_name, ?),
                  photo_url     = COALESCE(photo_url, ?),
                  provider      = 'google',
                  last_login_at = ?,
                  updated_at    = ?
            WHERE id = ?`,
        )
        .bind(
          token.firebaseUid,
          token.email,
          token.displayName,
          token.photoUrl,
          now,
          now,
          existing.id,
        ),
    ];
    await batch(db, stmts);

    return {
      user: {
        ...existing,
        firebase_uid: existing.firebase_uid ?? token.firebaseUid,
        email: token.email,
        display_name: existing.display_name ?? token.displayName,
        photo_url: existing.photo_url ?? token.photoUrl,
        last_login_at: now,
        updated_at: now,
      },
      created: false,
    };
  }

  // New user.
  const newUser: UserRow = {
    id: createId(),
    firebase_uid: token.firebaseUid,
    email: token.email,
    display_name: token.displayName,
    photo_url: token.photoUrl,
    provider: 'google',
    status: 'active',
    last_login_at: now,
    created_at: now,
    updated_at: now,
  };

  await batch(db, [
    db
      .prepare(
        `INSERT INTO users (
           id, firebase_uid, email, display_name, photo_url,
           provider, status, last_login_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, 'google', 'active', ?, ?, ?)`,
      )
      .bind(
        newUser.id,
        newUser.firebase_uid,
        newUser.email,
        newUser.display_name,
        newUser.photo_url,
        newUser.last_login_at,
        newUser.created_at,
        newUser.updated_at,
      ),
    buildActivityLogInsert(db, {
      workspace_id: null,
      board_id: null,
      entity_type: 'user',
      entity_id: newUser.id,
      actor_id: newUser.id,
      action_type: 'user.created',
      category: 'system',
      summary: `${newUser.display_name ?? 'Pengguna'} pertama kali masuk ke New Trello.`,
      visibility_scope: 'system_only',
      after_json: JSON.stringify({ email: newUser.email }),
    }),
  ]);

  return { user: newUser, created: true };
}

async function touchLastLogin(
  db: D1Database,
  userId: string,
  now: number,
): Promise<void> {
  await run(
    db
      .prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .bind(now, now, userId),
  );
}

export interface CreateSessionParams {
  env: Env;
  firebaseUser: VerifiedFirebaseUser;
  claimInvitations: boolean;
}

export async function createOrRefreshSession(
  params: CreateSessionParams,
): Promise<SessionPayload> {
  const { env, firebaseUser, claimInvitations } = params;
  const db = env.DB;
  const now = nowMillis();

  // Stage 1: check eligibility pre-user-create, using email and whatever
  // membership might exist from a prior session.
  const preUser = await findUser(db, firebaseUser.firebaseUid, firebaseUser.email);
  const pre = await loadEligibility(db, firebaseUser.email, preUser?.id ?? null, now);

  const isEligible =
    pre.isMasterActive ||
    pre.hasActiveWorkspaceMembership ||
    pre.hasActiveBoardMembership ||
    pre.hasPendingWorkspaceInvite ||
    pre.hasPendingBoardInvite;

  if (!isEligible) {
    throw Errors.notInvited();
  }

  // Stage 2: upsert the user row (creates user if first login).
  const { user } = await upsertUser(db, firebaseUser, now);

  // Stage 3: optionally claim pending invitations now that user.id is stable.
  let claimedWorkspace = 0;
  let claimedBoard = 0;
  if (claimInvitations) {
    const result = await claimAllInvitations(db, {
      userId: user.id,
      userEmail: firebaseUser.email,
      actorName: firebaseUser.displayName,
    });
    claimedWorkspace = result.workspace;
    claimedBoard = result.board;
  } else {
    await touchLastLogin(db, user.id, now);
  }

  // Stage 4: compute post-claim visibility + any remaining pending invites.
  const [visibleWorkspaces, visibleBoards, pending] = await Promise.all([
    getVisibleWorkspaces(db, user.id),
    getVisibleBoards(db, user.id),
    countPendingInvitations(db, firebaseUser.email, now),
  ]);

  return {
    user: {
      id: user.id,
      firebase_uid: user.firebase_uid ?? firebaseUser.firebaseUid,
      email: user.email,
      display_name: user.display_name,
      photo_url: user.photo_url,
      provider: 'google',
      status: user.status,
    },
    is_master_account: pre.isMasterActive,
    can_create_workspace: pre.isMasterActive,
    visible_workspaces: visibleWorkspaces,
    visible_boards: visibleBoards,
    pending_invitations: pending,
    claimed_invitations: {
      workspace: claimedWorkspace,
      board: claimedBoard,
    },
  };
}

export interface GetMeParams {
  env: Env;
  firebaseUser: VerifiedFirebaseUser;
}

/**
 * Lightweight read-only snapshot. Does NOT create the user or claim
 * invitations. If the user row does not exist yet, returns null so the caller
 * can prompt the client to hit POST /auth/session first.
 */
export async function getCurrentSession(
  params: GetMeParams,
): Promise<SessionPayload | null> {
  const { env, firebaseUser } = params;
  const db = env.DB;
  const now = nowMillis();

  const existing = await findUser(db, firebaseUser.firebaseUid, firebaseUser.email);
  if (!existing) return null;

  const pre = await loadEligibility(db, firebaseUser.email, existing.id, now);
  if (
    !pre.isMasterActive &&
    !pre.hasActiveWorkspaceMembership &&
    !pre.hasActiveBoardMembership &&
    !pre.hasPendingWorkspaceInvite &&
    !pre.hasPendingBoardInvite
  ) {
    throw Errors.notInvited();
  }

  const [visibleWorkspaces, visibleBoards, pending] = await Promise.all([
    getVisibleWorkspaces(db, existing.id),
    getVisibleBoards(db, existing.id),
    countPendingInvitations(db, firebaseUser.email, now),
  ]);

  return {
    user: {
      id: existing.id,
      firebase_uid: existing.firebase_uid ?? firebaseUser.firebaseUid,
      email: existing.email,
      display_name: existing.display_name,
      photo_url: existing.photo_url,
      provider: 'google',
      status: existing.status,
    },
    is_master_account: pre.isMasterActive,
    can_create_workspace: pre.isMasterActive,
    visible_workspaces: visibleWorkspaces,
    visible_boards: visibleBoards,
    pending_invitations: pending,
    claimed_invitations: { workspace: 0, board: 0 },
  };
}
