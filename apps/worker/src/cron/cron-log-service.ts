// apps/worker/src/cron/cron-log-service.ts
//
// Helper mencatat siklus hidup cron di tabel `cron_job_runs`. Setiap panggilan
// `recordCronStart` menghasilkan row baru dengan status `running`, dan
// `recordCronFinish` menutupnya dengan `success` / `failed` / `skipped`.

import type { D1Database } from '@cloudflare/workers-types';
import { run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { CRON_JOB_DB_MAPPING, type CronJobName } from './cron-types.js';

export interface CronRunHandle {
  id: string;
  startedAt: number;
  name: CronJobName;
  dbType: string;
}

export async function recordCronStart(
  db: D1Database,
  params: { name: CronJobName; cronExpression: string | null },
): Promise<CronRunHandle> {
  const id = createId();
  const started = nowMillis();
  const dbType = CRON_JOB_DB_MAPPING[params.name];
  await run(
    db
      .prepare(
        `INSERT INTO cron_job_runs (
           id, job_type, cron_expression, status, started_at,
           finished_at, duration_ms, error_message, metadata_json
         ) VALUES (?, ?, ?, 'running', ?, NULL, NULL, NULL, NULL)`,
      )
      .bind(id, dbType, params.cronExpression, started),
  );
  return { id, startedAt: started, name: params.name, dbType };
}

export async function recordCronFinish(
  db: D1Database,
  handle: CronRunHandle,
  params: {
    status: 'success' | 'failed' | 'skipped';
    metadata?: Record<string, unknown>;
    errorMessage?: string | null;
  },
): Promise<void> {
  const finished = nowMillis();
  const duration = finished - handle.startedAt;
  const metadata_json = params.metadata ? JSON.stringify(params.metadata) : null;
  await run(
    db
      .prepare(
        `UPDATE cron_job_runs
            SET status = ?,
                finished_at = ?,
                duration_ms = ?,
                error_message = ?,
                metadata_json = ?
          WHERE id = ?`,
      )
      .bind(
        params.status,
        finished,
        duration,
        params.errorMessage ? params.errorMessage.slice(0, 1024) : null,
        metadata_json,
        handle.id,
      ),
  );
}
