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
