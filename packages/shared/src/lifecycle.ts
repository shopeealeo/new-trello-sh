// packages/shared/src/lifecycle.ts
//
// Default retention, backup, and purge knobs. Values here are the SAFE
// defaults; environment variables may override them at runtime (see
// .env.example). Implementation of cron/backup/purge jobs lives in Tahap 15,
// but constants and helpers live here so Tahap 5+ can share them.

import type { DataRetentionMode } from './enums.js';

export const RETENTION_MONTHS_DEFAULT = 3;
export const BACKUP_MAX_ATTEMPTS_PER_DAY_DEFAULT = 3;
export const BACKUP_MAX_RETRY_DAYS_DEFAULT = 5;
export const PURGE_MAX_ATTEMPTS_PER_DAY_DEFAULT = 3;
export const PURGE_MAX_RETRY_DAYS_DEFAULT = 5;
export const DATA_RETENTION_MODE_DEFAULT: DataRetentionMode =
  'safe_current_state';

/** Tables whose rows carry a `retention_month` column and are eligible for
 *  lifecycle-driven purge *after* successful backup. */
export const RETAINED_TABLES = [
  'activity_logs',
  'realtime_outbox',
  'notifications',
  'telegram_notification_logs',
  'analytics_snapshots',
] as const;
export type RetainedTable = (typeof RETAINED_TABLES)[number];

/** Tables that carry "current state" data and MUST NEVER be purged based
 *  solely on age. They are only removed when the owning entity itself is
 *  hard-deleted by an explicit workflow. */
export const CURRENT_STATE_TABLES_DO_NOT_AGE_PURGE = [
  'users',
  'master_accounts',
  'workspaces',
  'workspace_members',
  'workspace_permission_overrides',
  'boards',
  'board_members',
  'board_permission_overrides',
  'lists',
  'cards',
  'labels',
  'card_labels',
  'card_assignees',
  'checklists',
  'checklist_items',
  'attachments',
  'comments',
  'workspace_invitations',
  'board_invitations',
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Normalize a Date (or unix millis) into a 'YYYY-MM' retention month bucket.
 * Uses UTC to match Cloudflare Workers Cron triggers.
 */
export function normalizeRetentionMonth(input: Date | number): string {
  const date = typeof input === 'number' ? new Date(input) : input;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Given "now", return the oldest month that has fallen out of the retention
 * window. Example: if now = 2026-05-09 and retentionMonths = 3, retention
 * window covers {Mar, Apr, May 2026}; the oldest month to back up+purge is
 * Feb 2026 → '2026-02'.
 */
export function getTargetBackupMonth(
  now: Date | number,
  retentionMonths: number = RETENTION_MONTHS_DEFAULT,
): string {
  const date = typeof now === 'number' ? new Date(now) : new Date(now.getTime());
  // Move back (retentionMonths) months to reach the month that is one step
  // older than the oldest month currently inside the retention window.
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - retentionMonths, 1),
  );
  return normalizeRetentionMonth(target);
}

/**
 * Determine whether a row with a given retention_month is *eligible* for
 * historical purge given "now" and retention window. A row is eligible if:
 *   - its retention_month is strictly older than the oldest month inside
 *     the retention window, AND
 *   - its backup_status has already moved to 'backed_up'.
 */
export function isEligibleForHistoricalPurge(params: {
  rowRetentionMonth: string;
  rowBackupStatus: 'not_yet' | 'backed_up' | 'purged';
  now: Date | number;
  retentionMonths?: number;
}): boolean {
  const { rowRetentionMonth, rowBackupStatus } = params;
  if (rowBackupStatus !== 'backed_up') return false;

  const target = getTargetBackupMonth(
    params.now,
    params.retentionMonths ?? RETENTION_MONTHS_DEFAULT,
  );
  // rowRetentionMonth must be <= target (i.e. Feb 2026 or older when target
  // is Feb 2026). Lexicographic comparison works because both sides use
  // zero-padded 'YYYY-MM'.
  return rowRetentionMonth <= target;
}

/**
 * Returns the label of the retention-month window currently considered
 * "active" (kept in D1 regardless of backup status). Helpful for debugging
 * or admin UI.
 */
export function getActiveRetentionMonths(
  now: Date | number,
  retentionMonths: number = RETENTION_MONTHS_DEFAULT,
): string[] {
  const date = typeof now === 'number' ? new Date(now) : new Date(now.getTime());
  const labels: string[] = [];
  for (let i = 0; i < retentionMonths; i++) {
    const d = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - i, 1),
    );
    labels.push(normalizeRetentionMonth(d));
  }
  return labels;
}
