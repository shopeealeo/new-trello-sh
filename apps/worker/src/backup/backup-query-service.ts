// apps/worker/src/backup/backup-query-service.ts
//
// Daftar tabel yang dimasukkan ke backup + helper untuk memuat baris per
// target_month. Setiap spec memakai prepared statement dengan satu parameter
// (`target_month`). Kolom tercantum eksplisit agar GAS selalu menerima header
// yang deterministik dan payload JSON dapat di-assemble sebagai
// `{ [column]: value }`.

import type { D1Database } from '@cloudflare/workers-types';
import { all } from '../db/d1.js';
import type { BackupTableSpec } from './backup-types.js';

const ACTIVITY_LOGS_COLUMNS = [
  'id', 'workspace_id', 'board_id', 'entity_type', 'entity_id',
  'actor_id', 'action_type', 'category', 'summary',
  'before_json', 'after_json', 'metadata_json',
  'visibility_scope', 'deep_link_uri', 'created_at',
  'retention_month', 'backup_status', 'purged_at',
];

const REALTIME_OUTBOX_COLUMNS = [
  'id', 'event_id', 'mutation_id', 'workspace_id', 'board_id',
  'entity_type', 'entity_id', 'action', 'event_payload_json',
  'status', 'attempts', 'last_error',
  'created_at', 'updated_at', 'published_at',
  'retention_month', 'backup_status', 'purged_at',
];

const NOTIFICATIONS_COLUMNS = [
  'id', 'workspace_id', 'board_id', 'user_id', 'type',
  'title', 'body', 'deep_link_uri', 'read_at', 'created_at',
  'retention_month', 'backup_status', 'purged_at',
];

const TELEGRAM_LOGS_COLUMNS = [
  'id', 'workspace_id', 'related_type', 'related_id', 'chat_id',
  'message_type', 'message_text', 'status', 'attempts', 'last_error',
  'sent_at', 'created_at',
  'retention_month', 'backup_status', 'purged_at',
];

export const BACKUP_TABLE_SPECS: BackupTableSpec[] = [
  {
    table_name: 'activity_logs',
    columns: ACTIVITY_LOGS_COLUMNS,
    selectSql: `SELECT ${ACTIVITY_LOGS_COLUMNS.join(', ')}
                  FROM activity_logs
                 WHERE retention_month <= ? AND backup_status = 'not_yet'`,
  },
  {
    table_name: 'realtime_outbox',
    columns: REALTIME_OUTBOX_COLUMNS,
    selectSql: `SELECT ${REALTIME_OUTBOX_COLUMNS.join(', ')}
                  FROM realtime_outbox
                 WHERE retention_month <= ? AND backup_status = 'not_yet'
                   AND status IN ('published','skipped')`,
  },
  {
    table_name: 'notifications',
    columns: NOTIFICATIONS_COLUMNS,
    selectSql: `SELECT ${NOTIFICATIONS_COLUMNS.join(', ')}
                  FROM notifications
                 WHERE retention_month <= ? AND backup_status = 'not_yet'`,
  },
  {
    table_name: 'telegram_notification_logs',
    columns: TELEGRAM_LOGS_COLUMNS,
    selectSql: `SELECT ${TELEGRAM_LOGS_COLUMNS.join(', ')}
                  FROM telegram_notification_logs
                 WHERE retention_month <= ? AND backup_status = 'not_yet'
                   AND status IN ('sent','skipped','failed')`,
  },
];

const BACKUP_TABLE_NAME_SET = new Set(
  BACKUP_TABLE_SPECS.map((spec) => spec.table_name),
);

export function isBackupTable(name: string): boolean {
  return BACKUP_TABLE_NAME_SET.has(name);
}

export async function collectRowsForTable(
  db: D1Database,
  spec: BackupTableSpec,
  targetMonth: string,
): Promise<Array<Record<string, unknown>>> {
  return all<Record<string, unknown>>(db.prepare(spec.selectSql).bind(targetMonth));
}

export function collectEligibleBackupSpecs(): BackupTableSpec[] {
  return BACKUP_TABLE_SPECS.slice();
}
