// apps/worker/src/permissions/permission-types.ts
//
// Types shared across the permission engine. Kept in Worker-land (not
// @new-trello/shared) because these describe Worker runtime shapes.

import type {
  AccessScope,
  AttachmentProvider,
  BoardRole,
  ChatRoomRole,
  MemberStatus,
  WorkspaceRole,
} from '@new-trello/shared';
import type { PermissionKeyExpanded } from '@new-trello/shared';

export type { PermissionKeyExpanded } from '@new-trello/shared';

/** Minimal identity of the acting user for permission checks. */
export interface PermissionSubject {
  user_id: string;
  firebase_uid?: string | null;
  email: string;
  status: 'active' | 'suspended' | 'deleted';
  is_master_account?: boolean;
}

/** Parameters the caller supplies to identify the target resource. */
type PermissionContextId = string | null | undefined;

export interface PermissionContext {
  workspace_id?: PermissionContextId;
  board_id?: PermissionContextId;
  list_id?: PermissionContextId;
  card_id?: PermissionContextId;
  comment_id?: PermissionContextId;
  attachment_id?: PermissionContextId;
  chat_room_id?: PermissionContextId;
  target_user_id?: PermissionContextId;
  label_id?: PermissionContextId;
  route_id?: PermissionContextId;
  telegram_target_id?: PermissionContextId;
  /** For ownership checks (e.g. comment.update_own). */
  resource_owner_id?: PermissionContextId;
}

// --- Loaded rows used by the resolver ---------------------------------------

export interface LoadedWorkspace {
  id: string;
  name: string;
  slug: string;
  deleted_at: number | null;
  archived_at: number | null;
  created_by: string;
}

export interface LoadedWorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  access_scope: AccessScope;
  status: MemberStatus;
}

export interface LoadedBoard {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  visibility: 'workspace' | 'private' | 'assigned_only';
  deleted_at: number | null;
  archived_at: number | null;
  created_by: string;
}

export interface LoadedBoardMember {
  id: string;
  board_id: string;
  user_id: string;
  role: BoardRole;
  permissions_json: string | null;
  status: MemberStatus;
}

export interface LoadedChatRoom {
  id: string;
  workspace_id: string;
  board_id: string | null;
  name: string;
  visibility: 'private' | 'workspace_members' | 'board_members' | 'external_visible';
  deleted_at: number | null;
  archived_at: number | null;
  created_by: string | null;
}

export interface LoadedChatRoomMember {
  id: string;
  room_id: string;
  user_id: string;
  role: ChatRoomRole;
  status: MemberStatus;
}

export interface LoadedPermissionOverride {
  permission_key: string;
  effect: 'allow' | 'deny';
}

/** Inline per-user per-board allow/deny map stored in board_members.permissions_json. */
export type InlinePermissions = Record<string, 'allow' | 'deny'>;

/** Snapshot passed into the resolver — callers are free to omit fields that
 *  don't apply to the permission being checked. */
export interface LoadedPermissionContext {
  workspace?: LoadedWorkspace | null;
  workspaceMember?: LoadedWorkspaceMember | null;
  workspaceOverrides?: LoadedPermissionOverride[];

  board?: LoadedBoard | null;
  boardMember?: LoadedBoardMember | null;
  boardOverrides?: LoadedPermissionOverride[];
  boardInlinePermissions?: InlinePermissions | null;

  chatRoom?: LoadedChatRoom | null;
  chatRoomMember?: LoadedChatRoomMember | null;
  chatRoomOverrides?: LoadedPermissionOverride[];

  resourceOwnerId?: string | null;
  attachmentProvider?: AttachmentProvider | 'r2' | 'imagekit' | 'telegram' | null;
}

// --- Decision ---------------------------------------------------------------

export type PermissionSource =
  | 'workspace_owner'
  | 'workspace_permission_overrides'
  | 'board_permission_overrides'
  | 'chat_room_permission_overrides'
  | 'board_members.permissions_json'
  | 'board_role_default'
  | 'chat_room_role_default'
  | 'workspace_role_default'
  | 'ownership'
  | 'fallback_deny'
  | 'unknown_permission'
  | 'user_inactive'
  | 'target_inaccessible'
  | 'access_scope_restricted'
  | 'no_membership';

export type PermissionReason =
  | 'WORKSPACE_OWNER'
  | 'EXPLICIT_DENY_WORKSPACE_OVERRIDE'
  | 'EXPLICIT_DENY_BOARD_OVERRIDE'
  | 'EXPLICIT_DENY_CHAT_OVERRIDE'
  | 'EXPLICIT_DENY_INLINE'
  | 'EXPLICIT_ALLOW_WORKSPACE_OVERRIDE'
  | 'EXPLICIT_ALLOW_BOARD_OVERRIDE'
  | 'EXPLICIT_ALLOW_CHAT_OVERRIDE'
  | 'EXPLICIT_ALLOW_INLINE'
  | 'ALLOWED_BY_BOARD_ROLE'
  | 'ALLOWED_BY_CHAT_ROLE'
  | 'ALLOWED_BY_WORKSPACE_ROLE'
  | 'ALLOWED_BY_OWNERSHIP'
  | 'DENIED_USER_INACTIVE'
  | 'DENIED_TARGET_INACCESSIBLE'
  | 'DENIED_UNKNOWN_PERMISSION'
  | 'DENIED_NO_MEMBERSHIP'
  | 'DENIED_ASSIGNED_BOARDS_ONLY'
  | 'DENIED_NO_EXPLICIT_ALLOW'
  | 'DENIED_BY_BOARD_ROLE'
  | 'DENIED_BY_CHAT_ROLE'
  | 'DENIED_BY_WORKSPACE_ROLE';

export interface PermissionDecision {
  allowed: boolean;
  permission: PermissionKeyExpanded;
  reason: PermissionReason;
  source: PermissionSource;
  user_id: string;
  workspace_id?: string | null;
  board_id?: string | null;
  chat_room_id?: string | null;
  /** Only populated in non-production to help debugging. */
  debug?: Record<string, unknown>;
}
