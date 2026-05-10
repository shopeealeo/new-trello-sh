// apps/worker/src/cron/cleanup-job.ts
//
// Cleanup ringan: idempotency_keys kedaluwarsa + cron_job_runs lama.
// Tidak menyentuh tabel business/current-state.

import type { Env } from '../env.js';
import { run } from '../db/d1.js';
import { nowMillis } from '../utils/time.js';

export interface CleanupSummary {
  idempotency_deleted: number;
  cron_runs_deleted: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function runCleanupFinishedJobs(env: Env): Promise<CleanupSummary> {
  const now = nowMillis();
  // Hapus idempotency_keys yang sudah expired.
  const idempotencyStmt = env.DB
    .prepare(`DELETE FROM idempotency_keys WHERE expires_at <= ?`)
    .bind(now);
  // Hapus cron_job_runs lebih dari 7 hari.
  const cronRunsStmt = env.DB
    .prepare(
      `DELETE FROM cron_job_runs
        WHERE started_at <= ?
          AND status IN ('success','failed','skipped')`,
    )
    .bind(now - SEVEN_DAYS_MS);
  await run(idempotencyStmt);
  await run(cronRunsStmt);
  return { idempotency_deleted: 0, cron_runs_deleted: 0 };
}
