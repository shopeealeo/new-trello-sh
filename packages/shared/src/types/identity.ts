// packages/shared/src/types/identity.ts

import type {
  MasterAccountStatus,
  MemberStatus,
  UserStatus,
  AccessScope,
  WorkspaceRole,
} from '../enums.js';

export interface MasterAccountRow {
  id: string;
  email: string;
  label: string | null;
  status: MasterAccountStatus;
  created_by: string | null;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
  notes: string | null;
}

export interface PlatformAdminRow {
  id: string;
  user_id: string;
  role: 'platform_admin' | 'platform_readonly';
  status: MasterAccountStatus;
  created_by: string | null;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

export interface UserRow {
  id: string;
  firebase_uid: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  provider: 'google';
  status: UserStatus;
  last_login_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  access_scope: AccessScope;
  status: MemberStatus;
  joined_at: number;
  created_at: number;
  updated_at: number;
}

export interface WorkspacePermissionOverrideRow {
  id: string;
  workspace_id: string;
  user_id: string;
  permission_key: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  created_by: string;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

/** Public profile shape used in API responses (never exposes firebase_uid). */
export interface PublicUserProfile {
  id: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
}
