// apps/worker/src/cron/cleanup-job.ts
//
// Cleanup ringan: idempotency_keys kedaluwarsa + cron_job_runs lama.
// Tidak menyentuh tabel business/current-state. Mengembalikan angka yang
// akurat dengan menghitung baris kandidat sebelum DELETE.

import type { Env } from '../env.js';
import { one, run } from '../db/d1.js';
import { nowMillis } from '../utils/time.js';

export interface CleanupSummary {
  idempotency_deleted: number;
  cron_runs_deleted: number;
  telegram_logs_deleted: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

async function countRows(
  env: Env,
  sql: string,
  params: unknown[],
): Promise<number> {
  const row = await one<{ c: number }>(env.DB.prepare(sql).bind(...params));
  return row?.c ?? 0;
}

export async function runCleanupFinishedJobs(env: Env): Promise<CleanupSummary> {
  const now = nowMillis();
  const cutoff = now - SEVEN_DAYS_MS;

  // 1. idempotency_keys yang sudah expired.
  const idempotencyDeleted = await countRows(
    env,
    `SELECT COUNT(*) AS c FROM idempotency_keys WHERE expires_at <= ?`,
    [now],
  );
  if (idempotencyDeleted > 0) {
    await run(
      env.DB
        .prepare(`DELETE FROM idempotency_keys WHERE expires_at <= ?`)
        .bind(now),
    );
  }

  // 2. cron_job_runs finished lebih dari 7 hari.
  const cronRunsDeleted = await countRows(
    env,
    `SELECT COUNT(*) AS c FROM cron_job_runs
       WHERE started_at <= ?
         AND status IN ('success','failed','skipped')`,
    [cutoff],
  );
  if (cronRunsDeleted > 0) {
    await run(
      env.DB
        .prepare(
          `DELETE FROM cron_job_runs
            WHERE started_at <= ?
              AND status IN ('success','failed','skipped')`,
        )
        .bind(cutoff),
    );
  }

  // 3. telegram_notification_logs yang sudah di-backup dan lebih dari 7 hari;
  //    row yang belum dibackup dibiarkan agar purge bulanan yang mengurus.
  const telegramDeleted = await countRows(
    env,
    `SELECT COUNT(*) AS c FROM telegram_notification_logs
       WHERE created_at <= ?
         AND backup_status = 'backed_up'`,
    [cutoff],
  );
  if (telegramDeleted > 0) {
    await run(
      env.DB
        .prepare(
          `DELETE FROM telegram_notification_logs
             WHERE created_at <= ?
               AND backup_status = 'backed_up'`,
        )
        .bind(cutoff),
    );
  }

  return {
    idempotency_deleted: idempotencyDeleted,
    cron_runs_deleted: cronRunsDeleted,
    telegram_logs_deleted: telegramDeleted,
  };
}
