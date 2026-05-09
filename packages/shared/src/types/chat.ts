// packages/shared/src/types/chat.ts
//
// Tahap 4.1 internal chat rooms.

import type {
  ChatMessageSourceType,
  ChatMessageType,
  ChatMessageVisibilityScope,
  ChatRoomRole,
  ChatRoomType,
  ChatRoomVisibility,
  MemberStatus,
} from '../enums.js';

export interface ChatProfileRow {
  id: string;
  user_id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  status: 'active' | 'suspended' | 'deleted';
  created_at: number;
  updated_at: number;
}

export interface ChatRoomRow {
  id: string;
  workspace_id: string;
  board_id: string | null;
  name: string;
  slug: string | null;
  description: string | null;
  room_type: ChatRoomType;
  visibility: ChatRoomVisibility;
  created_by: string | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface ChatRoomMemberRow {
  id: string;
  room_id: string;
  user_id: string;
  role: ChatRoomRole;
  status: MemberStatus;
  joined_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface ChatRoomPermissionOverrideRow {
  id: string;
  room_id: string;
  user_id: string;
  permission_key: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  created_by: string | null;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

export interface ChatMessageRow {
  id: string;
  workspace_id: string;
  board_id: string | null;
  room_id: string;
  thread_id: string | null;
  card_id: string | null;
  list_id: string | null;
  sender_id: string | null;
  body: string | null;
  message_type: ChatMessageType;
  visibility_scope: ChatMessageVisibilityScope;
  source_type: ChatMessageSourceType;
  source_id: string | null;
  /** JSON string: lightweight card metadata captured at send time. */
  card_snapshot_json: string | null;
  deep_link_uri: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface ChatMessageAttachmentRow {
  id: string;
  message_id: string;
  attachment_id: string;
  current_provider: 'r2' | 'imgbb' | 'imagekit';
  current_url: string | null;
  source_url: string | null;
  thumbnail_url: string | null;
  created_at: number;
  updated_at: number;
}

export interface ChatReactionRow {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: number;
}

export interface ChatReadReceiptRow {
  id: string;
  room_id: string;
  message_id: string;
  user_id: string;
  read_at: number;
}
