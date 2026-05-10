// apps/worker/src/purge/purge-safety-service.ts
//
// Whitelist tabel yang boleh dipurge oleh cron lifecycle Tahap 15. Daftar ini
// terpisah dari `CURRENT_STATE_TABLES_DO_NOT_AGE_PURGE` untuk memastikan
// tidak ada data aktif terhapus hanya karena umur.

import { CURRENT_STATE_TABLES_DO_NOT_AGE_PURGE } from '@new-trello/shared';

export const PURGE_ELIGIBLE_TABLES = [
  'activity_logs',
  'realtime_outbox',
  'notifications',
  'telegram_notification_logs',
] as const;
export type PurgeEligibleTable = (typeof PURGE_ELIGIBLE_TABLES)[number];

export function isPurgeEligibleTable(
  name: string,
): name is PurgeEligibleTable {
  return (PURGE_ELIGIBLE_TABLES as readonly string[]).includes(name);
}

export function isCurrentStateTable(name: string): boolean {
  return (CURRENT_STATE_TABLES_DO_NOT_AGE_PURGE as readonly string[]).includes(
    name,
  );
}

export function assertTableSafeToPurge(tableName: string): void {
  if (isCurrentStateTable(tableName)) {
    throw new Error(
      `Tabel "${tableName}" adalah current-state dan tidak boleh dipurge berdasarkan umur.`,
    );
  }
  if (!isPurgeEligibleTable(tableName)) {
    throw new Error(
      `Tabel "${tableName}" tidak termasuk dalam whitelist purge Tahap 15.`,
    );
  }
}
