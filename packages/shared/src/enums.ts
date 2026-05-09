// packages/shared/src/enums.ts
//
// Enum unions for New Trello. All enum values are string literals stored as
// TEXT columns in D1 with matching CHECK constraints (see
// migrations/0001_init.sql). Using `as const` tuples so we can derive both
// runtime arrays (for validators) and TypeScript union types.

export const WORKSPACE_ROLES = [
  'owner',
  'admin',
  'manager',
  'member',
  'viewer',
  'limited_guest',
] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const BOARD_ROLES = [
  'board_admin',
  'manager',
  'editor',
  'commenter',
  'viewer',
  'external_client',
] as const;
export type BoardRole = (typeof BOARD_ROLES)[number];

export const ACCESS_SCOPES = [
  'full_workspace',
  'assigned_boards_only',
] as const;
export type AccessScope = (typeof ACCESS_SCOPES)[number];

export const MEMBER_STATUSES = ['active', 'suspended', 'removed'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const INVITATION_STATUSES = [
  'pending',
  'accepted',
  'revoked',
  'expired',
] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const MASTER_ACCOUNT_STATUSES = [
  'active',
  'suspended',
  'revoked',
] as const;
export type MasterAccountStatus = (typeof MASTER_ACCOUNT_STATUSES)[number];

export const USER_STATUSES = ['active', 'suspended', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const PERMISSION_EFFECTS = ['allow', 'deny'] as const;
export type PermissionEffect = (typeof PERMISSION_EFFECTS)[number];

export const BOARD_VISIBILITIES = [
  'workspace',
  'private',
  'assigned_only',
] as const;
export type BoardVisibility = (typeof BOARD_VISIBILITIES)[number];

export const CARD_STATUSES = [
  'active',
  'completed',
  'archived',
  'deleted',
] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

export const CARD_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type CardPriority = (typeof CARD_PRIORITIES)[number];

export const COMMENT_VISIBILITY_SCOPES = [
  'internal',
  'board_members',
  'external_visible',
] as const;
export type CommentVisibilityScope =
  (typeof COMMENT_VISIBILITY_SCOPES)[number];

export const ATTACHMENT_PROVIDERS = ['imgbb', 'imagekit'] as const;
export type AttachmentProvider = (typeof ATTACHMENT_PROVIDERS)[number];

/** Extended provider list used by the multi-provider pipeline
 *  (attachment_provider_assets + media_delivery_jobs) introduced in Tahap 4.1.
 *  `telegram` and `r2` are not "canonical" storage providers in MVP, but they
 *  appear as provider rows for delivery audit. */
export const ATTACHMENT_PROVIDER_EXTENDED = [
  'r2',
  'imgbb',
  'imagekit',
  'telegram',
] as const;
export type AttachmentProviderExtended =
  (typeof ATTACHMENT_PROVIDER_EXTENDED)[number];

export const ACTIVITY_CATEGORIES = [
  'comments',
  'deletions',
  'edits',
  'structure_changes',
  'movement',
  'attachments',
  'permissions',
  'invitations',
  'backups',
  'purges',
  'system',
  'security',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTIVITY_VISIBILITY_SCOPES = [
  'internal',
  'workspace_members',
  'board_members',
  'external_visible',
  'system_only',
] as const;
export type ActivityVisibilityScope =
  (typeof ACTIVITY_VISIBILITY_SCOPES)[number];

export const REALTIME_OUTBOX_STATUSES = [
  'pending',
  'published',
  'failed',
  'skipped',
] as const;
export type RealtimeOutboxStatus = (typeof REALTIME_OUTBOX_STATUSES)[number];

export const BACKUP_STATUSES = [
  'pending',
  'running',
  'success',
  'failed_for_day',
  'failed_final',
  'skipped',
] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

export const PURGE_STATUSES = [
  'pending',
  'running',
  'success',
  'failed_for_day',
  'failed_final',
  'blocked_by_backup_failure',
  'skipped',
] as const;
export type PurgeStatus = (typeof PURGE_STATUSES)[number];

export const TELEGRAM_NOTIFICATION_STATUSES = [
  'pending',
  'sent',
  'failed',
  'skipped',
] as const;
export type TelegramNotificationStatus =
  (typeof TELEGRAM_NOTIFICATION_STATUSES)[number];

export const TELEGRAM_CONFIG_SCOPES = ['global', 'workspace'] as const;
export type TelegramConfigScope = (typeof TELEGRAM_CONFIG_SCOPES)[number];

export const DATA_RETENTION_MODES = [
  'safe_current_state',
  'strict_three_months',
] as const;
export type DataRetentionMode = (typeof DATA_RETENTION_MODES)[number];

export const CRON_JOB_TYPES = [
  'monthly_backup',
  'daily_backup_retry',
  'purge_after_backup',
  'mark_expired_invitations',
  'outbox_retry',
] as const;
export type CronJobType = (typeof CRON_JOB_TYPES)[number];

export const BACKUP_ROW_STATUSES = ['not_yet', 'backed_up', 'purged'] as const;
export type BackupRowStatus = (typeof BACKUP_ROW_STATUSES)[number];


// ---------------------------------------------------------------------------
// Tahap 4.1 additions — media capture, chat rooms, tag routing.
// ---------------------------------------------------------------------------

export const MEDIA_CAPTURE_SESSION_STATUSES = [
  'open',
  'finalized',
  'expired',
  'cancelled',
] as const;
export type MediaCaptureSessionStatus =
  (typeof MEDIA_CAPTURE_SESSION_STATUSES)[number];

export const MEDIA_CAPTURE_ITEM_STATUSES = [
  'draft',
  'queued',
  'delivered',
  'failed',
  'cancelled',
] as const;
export type MediaCaptureItemStatus =
  (typeof MEDIA_CAPTURE_ITEM_STATUSES)[number];

export const ATTACHMENT_PROVIDER_ASSET_STATUSES = [
  'pending',
  'stored',
  'uploading',
  'success',
  'failed',
  'failed_final',
  'ready_to_delete',
  'deleted',
  'skipped',
] as const;
export type AttachmentProviderAssetStatus =
  (typeof ATTACHMENT_PROVIDER_ASSET_STATUSES)[number];

export const MEDIA_DELIVERY_JOB_TYPES = [
  'telegram_send_photo',
  'store_to_r2',
  'upload_to_imgbb',
  'upload_to_imagekit',
  'delete_r2_after_success',
  'create_chat_message',
  'update_chat_attachment_url',
] as const;
export type MediaDeliveryJobType = (typeof MEDIA_DELIVERY_JOB_TYPES)[number];

export const MEDIA_DELIVERY_JOB_STATUSES = [
  'pending',
  'running',
  'success',
  'failed_for_day',
  'failed_final',
  'skipped',
] as const;
export type MediaDeliveryJobStatus =
  (typeof MEDIA_DELIVERY_JOB_STATUSES)[number];

export const TELEGRAM_TARGET_TYPES = ['user', 'group', 'channel'] as const;
export type TelegramTargetType = (typeof TELEGRAM_TARGET_TYPES)[number];

export const LABEL_ROUTE_TARGET_TYPES = [
  'telegram_user',
  'telegram_group',
  'telegram_channel',
  'chat_room',
] as const;
export type LabelRouteTargetType = (typeof LABEL_ROUTE_TARGET_TYPES)[number];

export const CHAT_ROOM_TYPES = [
  'workspace',
  'board',
  'label_route',
  'system',
] as const;
export type ChatRoomType = (typeof CHAT_ROOM_TYPES)[number];

export const CHAT_ROOM_VISIBILITIES = [
  'private',
  'workspace_members',
  'board_members',
  'external_visible',
] as const;
export type ChatRoomVisibility = (typeof CHAT_ROOM_VISIBILITIES)[number];

export const CHAT_ROOM_ROLES = [
  'room_owner',
  'room_admin',
  'moderator',
  'member',
  'commenter',
  'viewer',
] as const;
export type ChatRoomRole = (typeof CHAT_ROOM_ROLES)[number];

export const CHAT_MESSAGE_TYPES = [
  'text',
  'image',
  'file',
  'system',
  'card_event',
] as const;
export type ChatMessageType = (typeof CHAT_MESSAGE_TYPES)[number];

export const CHAT_MESSAGE_SOURCE_TYPES = [
  'manual',
  'card_attachment',
  'telegram_mirror',
  'system_event',
  'label_route',
] as const;
export type ChatMessageSourceType =
  (typeof CHAT_MESSAGE_SOURCE_TYPES)[number];

export const CHAT_MESSAGE_VISIBILITY_SCOPES = [
  'internal',
  'workspace_members',
  'board_members',
  'external_visible',
  'system_only',
] as const;
export type ChatMessageVisibilityScope =
  (typeof CHAT_MESSAGE_VISIBILITY_SCOPES)[number];
