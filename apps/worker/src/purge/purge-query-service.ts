// apps/worker/src/purge/purge-query-service.ts
//
// Query DELETE per tabel untuk target_month tertentu. Setiap query memakai
// bind parameter dan memanfaatkan kolom `retention_month` + `backup_status`
// yang sudah dijaga pipeline backup.

import type { D1Database } from '@cloudflare/workers-types';
import { one, run } from '../db/d1.js';
import {
  assertTableSafeToPurge,
  type PurgeEligibleTable,
} from './purge-safety-service.js';

export interface PurgeCountResult {
  rows_deleted: number;
}

async function countBackedUpRows(
  db: D1Database,
  tableName: string,
  targetMonth: string,
): Promise<number> {
  const row = await one<{ c: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM ${tableName}
          WHERE retention_month <= ? AND backup_status = 'backed_up'`,
      )
      .bind(targetMonth),
  );
  return row?.c ?? 0;
}

export async function purgeEligibleRows(
  db: D1Database,
  tableName: PurgeEligibleTable,
  targetMonth: string,
): Promise<PurgeCountResult> {
  assertTableSafeToPurge(tableName);
  const beforeCount = await countBackedUpRows(db, tableName, targetMonth);
  if (beforeCount === 0) {
    return { rows_deleted: 0 };
  }
  // Hard delete diizinkan karena row sudah diexport ke Google Sheets (GAS)
  // dan di tandai backed_up. Jika masih ada row yang belum backed_up, ia
  // otomatis tidak tersentuh karena filter di WHERE.
  await run(
    db
      .prepare(
        `DELETE FROM ${tableName}
          WHERE retention_month <= ? AND backup_status = 'backed_up'`,
      )
      .bind(targetMonth),
  );
  const afterCount = await countBackedUpRows(db, tableName, targetMonth);
  return { rows_deleted: beforeCount - afterCount };
}
