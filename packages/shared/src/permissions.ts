// packages/shared/src/permissions.ts
//
// Canonical list of permission keys used across Worker and frontend.
// Keys are kept as string literals to make CHECK constraints and logs readable.
// Any new key MUST be added here and in .kiro/steering/permissions.md.

export const WORKSPACE_PERMISSIONS = [
  'workspace.view',
  'workspace.update',
  'workspace.delete',
  'workspace.invite_member',
  'workspace.remove_member',
  'workspace.manage_roles',
  'workspace.create_board',
  'workspace.view_all_boards',
  'workspace.view_audit_log',
  'workspace.export',
] as const;

export const BOARD_PERMISSIONS = [
  'board.view',
  'board.update',
  'board.archive',
  'board.restore',
  'board.delete',
  'board.invite_member',
  'board.manage_roles',
  'board.view_activity',
  'board.export',
] as const;

export const LIST_PERMISSIONS = [
  'list.create',
  'list.update',
  'list.move',
  'list.archive',
  'list.restore',
  'list.delete',
] as const;

export const CARD_PERMISSIONS = [
  'card.view',
  'card.create',
  'card.update',
  'card.move',
  'card.archive',
  'card.restore',
  'card.delete',
  'card.assign_member',
  'card.manage_labels',
  'card.set_due_date',
  'card.comment',
  'card.upload_attachment',
  'card.view_activity',
] as const;

export const COMMENT_PERMISSIONS = [
  'comment.create',
  'comment.update_own',
  'comment.delete_own',
  'comment.moderate',
] as const;

export const ATTACHMENT_PERMISSIONS = [
  'attachment.upload',
  'attachment.delete_own',
  'attachment.moderate',
] as const;

export const AUDIT_PERMISSIONS = ['audit_log.view'] as const;

export const BACKUP_PERMISSIONS = [
  'backup.create',
  'backup.view',
  'backup.export',
] as const;

export const PURGE_PERMISSIONS = ['purge.run', 'purge.view'] as const;

export const SYSTEM_PERMISSIONS = [
  'system.telegram_notify',
  'system.cron_run',
  'system.backup_retry',
  'system.purge_retry',
] as const;

export const ALL_PERMISSIONS = [
  ...WORKSPACE_PERMISSIONS,
  ...BOARD_PERMISSIONS,
  ...LIST_PERMISSIONS,
  ...CARD_PERMISSIONS,
  ...COMMENT_PERMISSIONS,
  ...ATTACHMENT_PERMISSIONS,
  ...AUDIT_PERMISSIONS,
  ...BACKUP_PERMISSIONS,
  ...PURGE_PERMISSIONS,
  ...SYSTEM_PERMISSIONS,
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

/** Runtime-safe Set for O(1) membership checks (e.g. validator lookups). */
export const PERMISSION_KEY_SET: ReadonlySet<string> = new Set(ALL_PERMISSIONS);

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEY_SET.has(value);
}

/** Buckets used to decide which scope loader to hit (workspace vs board). */
export function getPermissionScope(
  key: PermissionKey,
): 'workspace' | 'board' | 'system' {
  if (key.startsWith('workspace.')) return 'workspace';
  if (key.startsWith('system.')) return 'system';
  if (
    key.startsWith('backup.') ||
    key.startsWith('purge.') ||
    key === 'audit_log.view'
  ) {
    return 'system';
  }
  return 'board';
}


// ---------------------------------------------------------------------------
// Tahap 4.1 additions — chat rooms, media routing, Telegram/label routing,
// list preferences.
// ---------------------------------------------------------------------------

export const CHAT_PERMISSIONS = [
  'chat.room.view',
  'chat.room.send_message',
  'chat.room.reply',
  'chat.room.delete_own_message',
  'chat.room.delete_any_message',
  'chat.room.manage_members',
  'chat.room.manage_settings',
  'chat.room.view_history',
  'chat.room.attach_file',
] as const;

export const MEDIA_PERMISSIONS = [
  'media.capture.create',
  'media.capture.finalize',
  'media.attachment.view',
  'media.attachment.delete',
  'media.attachment.route_telegram',
  'media.attachment.route_chat',
  'media.attachment.retry_upload',
  'media.attachment.manage_provider',
] as const;

export const TELEGRAM_TARGET_PERMISSIONS = [
  'telegram.target.create',
  'telegram.target.update',
  'telegram.target.delete',
  'telegram.target.enable',
  'telegram.target.disable',
] as const;

export const LABEL_ROUTE_PERMISSIONS = [
  'label.route.create',
  'label.route.update',
  'label.route.delete',
  'label.route.enable',
  'label.route.disable',
] as const;

export const LIST_PREFERENCE_PERMISSIONS = [
  'list.preference.update_own',
  'list.move_to_board',
] as const;

export const ALL_PERMISSIONS_TAHAP_4_1 = [
  ...CHAT_PERMISSIONS,
  ...MEDIA_PERMISSIONS,
  ...TELEGRAM_TARGET_PERMISSIONS,
  ...LABEL_ROUTE_PERMISSIONS,
  ...LIST_PREFERENCE_PERMISSIONS,
] as const;

/**
 * Master list of every permission key the application recognises.
 * `ALL_PERMISSIONS` in this module is the Tahap 4 baseline; callers that need
 * the fully expanded set (baseline + Tahap 4.1 additions) should use this
 * array. Keeping the baseline untouched lets older code continue to work.
 */
export const ALL_PERMISSIONS_EXPANDED = [
  ...ALL_PERMISSIONS,
  ...ALL_PERMISSIONS_TAHAP_4_1,
] as const;

export type ChatPermissionKey = (typeof CHAT_PERMISSIONS)[number];
export type MediaPermissionKey = (typeof MEDIA_PERMISSIONS)[number];
export type TelegramTargetPermissionKey =
  (typeof TELEGRAM_TARGET_PERMISSIONS)[number];
export type LabelRoutePermissionKey =
  (typeof LABEL_ROUTE_PERMISSIONS)[number];
export type ListPreferencePermissionKey =
  (typeof LIST_PREFERENCE_PERMISSIONS)[number];

export type PermissionKeyExpanded =
  | PermissionKey
  | ChatPermissionKey
  | MediaPermissionKey
  | TelegramTargetPermissionKey
  | LabelRoutePermissionKey
  | ListPreferencePermissionKey;

/** Runtime-safe Set covering both Tahap 4 baseline and Tahap 4.1 additions. */
export const PERMISSION_KEY_SET_EXPANDED: ReadonlySet<string> = new Set(
  ALL_PERMISSIONS_EXPANDED,
);

export function isPermissionKeyExpanded(
  value: string,
): value is PermissionKeyExpanded {
  return PERMISSION_KEY_SET_EXPANDED.has(value);
}
