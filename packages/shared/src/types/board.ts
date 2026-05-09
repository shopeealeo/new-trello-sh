// packages/shared/src/types/board.ts

import type {
  BoardRole,
  BoardVisibility,
  InvitationStatus,
  MemberStatus,
  PermissionEffect,
} from '../enums.js';

export interface BoardRow {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: BoardVisibility;
  position: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface BoardMemberRow {
  id: string;
  board_id: string;
  user_id: string;
  role: BoardRole;
  /** Stored as JSON string in D1; callers must parse. Structure:
   *  `{ "card.move": "allow" | "deny", ... }` */
  permissions_json: string | null;
  status: MemberStatus;
  joined_at: number;
  created_at: number;
  updated_at: number;
  server_revision: number;
}

export type InlinePermissionMap = Record<string, PermissionEffect>;

export interface BoardPermissionOverrideRow {
  id: string;
  board_id: string;
  user_id: string;
  permission_key: string;
  effect: PermissionEffect;
  reason: string | null;
  created_by: string;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

export interface BoardInvitationRow {
  id: string;
  workspace_id: string;
  board_id: string;
  email: string;
  role: BoardRole;
  permissions_json: string | null;
  token_hash: string;
  status: InvitationStatus;
  invited_by: string;
  accepted_by: string | null;
  expires_at: number;
  created_at: number;
  updated_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
  revoked_by: string | null;
  server_revision: number;
}
