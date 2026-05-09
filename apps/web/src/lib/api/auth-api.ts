// apps/web/src/lib/api/auth-api.ts

import { apiGet, apiPost } from './client.js';

export interface SessionUser {
  id: string;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  provider: 'google';
  status: 'active' | 'suspended' | 'deleted';
}

export interface VisibleWorkspace {
  id: string;
  name: string;
  slug: string;
  role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
}

export interface VisibleBoard {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  visibility: 'workspace' | 'private' | 'assigned_only';
  board_role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest'
    | null;
  workspace_access_scope:
    | 'full_workspace'
    | 'assigned_boards_only'
    | null;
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

/**
 * POST /auth/session — bootstrap user, auto-claim invitation yang cocok dengan
 * email login, dan kembalikan snapshot dashboard.
 */
export function createSession(
  claimInvitations = true,
): Promise<SessionPayload> {
  return apiPost<SessionPayload>('/auth/session', {
    claim_invitations: claimInvitations,
  });
}

/** GET /me — snapshot read-only. Tidak membuat user baru. */
export function getMe(): Promise<SessionPayload> {
  return apiGet<SessionPayload>('/me');
}
