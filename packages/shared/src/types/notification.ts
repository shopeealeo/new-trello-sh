// packages/shared/src/types/notification.ts

import type {
  BackupRowStatus,
  TelegramConfigScope,
  TelegramNotificationStatus,
} from '../enums.js';

export interface NotificationRow {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  deep_link_uri: string | null;
  read_at: number | null;
  created_at: number;
  retention_month: string;
  backup_status: BackupRowStatus;
  purged_at: number | null;
}

export interface NotificationReadRow {
  id: string;
  notification_id: string;
  user_id: string;
  read_at: number;
}

export interface TelegramNotificationConfigRow {
  id: string;
  workspace_id: string | null;
  config_scope: TelegramConfigScope;
  chat_id: string;
  bot_name: string | null;
  enabled: 0 | 1;
  notify_backup: 0 | 1;
  notify_purge: 0 | 1;
  notify_errors: 0 | 1;
  created_by: string | null;
  created_at: number;
  updated_at: number;
}

export interface TelegramNotificationLogRow {
  id: string;
  workspace_id: string | null;
  related_type: string | null;
  related_id: string | null;
  chat_id: string;
  message_type: string;
  message_text: string;
  status: TelegramNotificationStatus;
  attempts: number;
  last_error: string | null;
  sent_at: number | null;
  created_at: number;
  retention_month: string;
  backup_status: BackupRowStatus;
  purged_at: number | null;
}

/** Canonical list of Telegram message types. Kept here so Worker and admin
 *  UI share the same vocabulary. Bodies live in Bahasa Indonesia templates
 *  elsewhere (see docs/tahap-4-backup-gas-telegram-contract.md). */
export const TELEGRAM_MESSAGE_TYPES = [
  'backup.started',
  'backup.success',
  'backup.failed_attempt_1',
  'backup.failed_attempt_2',
  'backup.failed_attempt_3',
  'backup.failed_for_day',
  'backup.failed_final',
  'purge.started',
  'purge.success',
  'purge.failed',
  'purge.blocked_by_backup_failure',
  'retention.summary_monthly',
  'cron.error',
  'gas.error',
  'telegram.send_error',
] as const;
export type TelegramMessageType = (typeof TELEGRAM_MESSAGE_TYPES)[number];
