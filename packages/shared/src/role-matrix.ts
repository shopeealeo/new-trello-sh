// packages/shared/src/role-matrix.ts
//
// Static role -> permission matrices. Single source of truth used by both the
// Worker permission engine and any future frontend that wants to pre-compute
// UX hints (buttons shown/hidden). All decisions that actually gate access
// happen in the Worker.
//
// Legend:
//   true  -> allowed by default for this role
//   false -> denied by default
//   NOT PRESENT -> irrelevant for this role's scope (treated as false)
//
// Matrices cover only *defaults*. Per-user overrides come from
// workspace_permission_overrides / board_permission_overrides /
// chat_room_permission_overrides / board_members.permissions_json and are
// resolved by the permission service.

import type {
  BoardRole,
  ChatRoomRole,
  WorkspaceRole,
} from './enums.js';

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export const WORKSPACE_ROLE_MATRIX: Record<WorkspaceRole, Record<string, boolean>> = {
  owner: {
    'workspace.view': true,
    'workspace.update': true,
    'workspace.delete': true,
    'workspace.invite_member': true,
    'workspace.remove_member': true,
    'workspace.manage_roles': true,
    'workspace.create_board': true,
    'workspace.view_all_boards': true,
    'workspace.view_audit_log': true,
    'workspace.export': true,
  },
  admin: {
    'workspace.view': true,
    'workspace.update': true,
    'workspace.delete': false,
    'workspace.invite_member': true,
    'workspace.remove_member': true,
    'workspace.manage_roles': true,
    'workspace.create_board': true,
    'workspace.view_all_boards': true,
    'workspace.view_audit_log': true,
    'workspace.export': true,
  },
  manager: {
    'workspace.view': true,
    'workspace.update': false,
    'workspace.delete': false,
    'workspace.invite_member': false,
    'workspace.remove_member': false,
    'workspace.manage_roles': false,
    // NOTE: default deny. Grant via workspace_permission_overrides allow.
    'workspace.create_board': false,
    'workspace.view_all_boards': true,
    'workspace.view_audit_log': true,
    'workspace.export': true,
  },
  member: {
    'workspace.view': true,
    'workspace.update': false,
    'workspace.delete': false,
    'workspace.invite_member': false,
    'workspace.remove_member': false,
    'workspace.manage_roles': false,
    'workspace.create_board': false,
    'workspace.view_all_boards': true,
    'workspace.view_audit_log': false,
    'workspace.export': false,
  },
  viewer: {
    'workspace.view': true,
    'workspace.update': false,
    'workspace.delete': false,
    'workspace.invite_member': false,
    'workspace.remove_member': false,
    'workspace.manage_roles': false,
    'workspace.create_board': false,
    'workspace.view_all_boards': true,
    'workspace.view_audit_log': false,
    'workspace.export': false,
  },
  limited_guest: {
    // A limited_guest can see the workspace shell (to navigate to their one
    // board) but cannot enumerate all boards or do anything else workspace-wide.
    'workspace.view': true,
    'workspace.update': false,
    'workspace.delete': false,
    'workspace.invite_member': false,
    'workspace.remove_member': false,
    'workspace.manage_roles': false,
    'workspace.create_board': false,
    'workspace.view_all_boards': false,
    'workspace.view_audit_log': false,
    'workspace.export': false,
  },
};

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

export const BOARD_ROLE_MATRIX: Record<BoardRole, Record<string, boolean>> = {
  board_admin: {
    'board.view': true,
    'board.update': true,
    'board.archive': true,
    'board.restore': true,
    'board.delete': true,
    'board.invite_member': true,
    'board.manage_roles': true,
    'board.view_activity': true,
    'board.export': true,
    'list.create': true,
    'list.update': true,
    'list.move': true,
    'list.archive': true,
    'list.restore': true,
    'list.delete': true,
    'list.move_to_board': true,
    'list.preference.update_own': true,
    'card.view': true,
    'card.create': true,
    'card.update': true,
    'card.move': true,
    'card.archive': true,
    'card.restore': true,
    'card.delete': true,
    'card.assign_member': true,
    'card.manage_labels': true,
    'card.set_due_date': true,
    'card.comment': true,
    'card.upload_attachment': true,
    'card.view_activity': true,
    'comment.create': true,
    'comment.update_own': true,
    'comment.delete_own': true,
    'comment.moderate': true,
    'attachment.upload': true,
    'attachment.delete_own': true,
    'attachment.moderate': true,
    'media.capture.create': true,
    'media.capture.finalize': true,
    'media.attachment.view': true,
    'media.attachment.delete': true,
    'media.attachment.route_telegram': true,
    'media.attachment.route_chat': true,
    'media.attachment.retry_upload': true,
    'media.attachment.manage_provider': true,
    'label.route.create': true,
    'label.route.update': true,
    'label.route.delete': true,
    'label.route.enable': true,
    'label.route.disable': true,
    'telegram.target.create': true,
    'telegram.target.update': true,
    'telegram.target.delete': true,
    'telegram.target.enable': true,
    'telegram.target.disable': true,
  },
  manager: {
    'board.view': true,
    'board.update': false,
    'board.archive': true,
    'board.restore': true,
    'board.delete': false,
    'board.invite_member': false,
    'board.manage_roles': false,
    'board.view_activity': true,
    'board.export': true,
    'list.create': true,
    'list.update': true,
    'list.move': true,
    'list.archive': true,
    'list.restore': true,
    'list.delete': false,
    'list.move_to_board': false,
    'list.preference.update_own': true,
    'card.view': true,
    'card.create': true,
    'card.update': true,
    'card.move': true,
    'card.archive': true,
    'card.restore': true,
    'card.delete': false,
    'card.assign_member': true,
    'card.manage_labels': true,
    'card.set_due_date': true,
    'card.comment': true,
    'card.upload_attachment': true,
    'card.view_activity': true,
    'comment.create': true,
    'comment.update_own': true,
    'comment.delete_own': true,
    'comment.moderate': false,
    'attachment.upload': true,
    'attachment.delete_own': true,
    'attachment.moderate': false,
    'media.capture.create': true,
    'media.capture.finalize': true,
    'media.attachment.view': true,
    'media.attachment.delete': false,
    'media.attachment.route_telegram': true,
    'media.attachment.route_chat': true,
    'media.attachment.retry_upload': true,
    'media.attachment.manage_provider': false,
  },
  editor: {
    'board.view': true,
    'board.view_activity': true,
    'list.create': true,
    'list.update': true,
    'list.move': true,
    'list.preference.update_own': true,
    'card.view': true,
    'card.create': true,
    'card.update': true,
    'card.move': true,
    'card.archive': true,
    'card.restore': true,
    'card.delete': false,
    'card.assign_member': true,
    'card.manage_labels': true,
    'card.set_due_date': true,
    'card.comment': true,
    'card.upload_attachment': true,
    'card.view_activity': true,
    'comment.create': true,
    'comment.update_own': true,
    'comment.delete_own': true,
    'attachment.upload': true,
    'attachment.delete_own': true,
    'media.capture.create': true,
    'media.capture.finalize': true,
    'media.attachment.view': true,
  },
  commenter: {
    'board.view': true,
    'board.view_activity': true,
    'card.view': true,
    'card.view_activity': true,
    'card.comment': true,
    'comment.create': true,
    'comment.update_own': true,
    'comment.delete_own': true,
    'media.attachment.view': true,
    'list.preference.update_own': true,
  },
  viewer: {
    'board.view': true,
    'board.view_activity': true,
    'card.view': true,
    'card.view_activity': true,
    'media.attachment.view': true,
    'list.preference.update_own': true,
  },
  external_client: {
    'board.view': true,
    'card.view': true,
    'media.attachment.view': true,
    'list.preference.update_own': true,
    // Comments default DENIED for external_client; workspace owner/admin
    // must explicitly allow via board_permission_overrides or
    // board_members.permissions_json.
  },
};

// ---------------------------------------------------------------------------
// Chat room
// ---------------------------------------------------------------------------

export const CHAT_ROOM_ROLE_MATRIX: Record<ChatRoomRole, Record<string, boolean>> = {
  room_owner: {
    'chat.room.view': true,
    'chat.room.send_message': true,
    'chat.room.reply': true,
    'chat.room.delete_own_message': true,
    'chat.room.delete_any_message': true,
    'chat.room.manage_members': true,
    'chat.room.manage_settings': true,
    'chat.room.view_history': true,
    'chat.room.attach_file': true,
  },
  room_admin: {
    'chat.room.view': true,
    'chat.room.send_message': true,
    'chat.room.reply': true,
    'chat.room.delete_own_message': true,
    'chat.room.delete_any_message': true,
    'chat.room.manage_members': true,
    'chat.room.manage_settings': false,
    'chat.room.view_history': true,
    'chat.room.attach_file': true,
  },
  moderator: {
    'chat.room.view': true,
    'chat.room.send_message': true,
    'chat.room.reply': true,
    'chat.room.delete_own_message': true,
    'chat.room.delete_any_message': true,
    'chat.room.manage_members': false,
    'chat.room.manage_settings': false,
    'chat.room.view_history': true,
    'chat.room.attach_file': true,
  },
  member: {
    'chat.room.view': true,
    'chat.room.send_message': true,
    'chat.room.reply': true,
    'chat.room.delete_own_message': true,
    'chat.room.delete_any_message': false,
    'chat.room.manage_members': false,
    'chat.room.manage_settings': false,
    'chat.room.view_history': true,
    'chat.room.attach_file': true,
  },
  commenter: {
    'chat.room.view': true,
    'chat.room.send_message': false,
    'chat.room.reply': true,
    'chat.room.delete_own_message': false,
    'chat.room.delete_any_message': false,
    'chat.room.manage_members': false,
    'chat.room.manage_settings': false,
    'chat.room.view_history': true,
    'chat.room.attach_file': false,
  },
  viewer: {
    'chat.room.view': true,
    'chat.room.send_message': false,
    'chat.room.reply': false,
    'chat.room.delete_own_message': false,
    'chat.room.delete_any_message': false,
    'chat.room.manage_members': false,
    'chat.room.manage_settings': false,
    'chat.room.view_history': true,
    'chat.room.attach_file': false,
  },
};

// ---------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------

export function getWorkspaceRoleDefaults(role: WorkspaceRole): Record<string, boolean> {
  return WORKSPACE_ROLE_MATRIX[role] ?? {};
}

export function getBoardRoleDefaults(role: BoardRole): Record<string, boolean> {
  return BOARD_ROLE_MATRIX[role] ?? {};
}

export function getChatRoomRoleDefaults(role: ChatRoomRole): Record<string, boolean> {
  return CHAT_ROOM_ROLE_MATRIX[role] ?? {};
}
