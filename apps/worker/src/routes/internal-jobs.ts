// apps/worker/src/routes/internal-jobs.ts
//
// POST /internal/jobs/run — memicu job operasional secara manual tanpa
// perlu menunggu cron. Dilindungi header `X-Internal-Job-Secret`.

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { success } from '../http/response.js';
import { parseRequestJson } from '../utils/json.js';
import { rateLimit } from '../http/rate-limit.js';
import {
  runBackupRetry,
  runMonthlyBackupKickoff,
} from '../backup/backup-job.js';
import { runPurgeAfterBackup } from '../purge/purge-job.js';
import { runMediaCronJob } from '../cron/media-cron-job.js';
import { runRealtimePublisherCronJob } from '../cron/realtime-publisher-cron-job.js';
import { runCleanupFinishedJobs } from '../cron/cleanup-job.js';

type InternalJobName =
  | 'realtime'
  | 'media'
  | 'backup'
  | 'backup_retry'
  | 'purge'
  | 'cleanup'
  | 'all';

interface InternalJobInput {
  job?: InternalJobName;
  target_month?: string;
}

function isInternalJobName(value: unknown): value is InternalJobName {
  return (
    value === 'realtime' ||
    value === 'media' ||
    value === 'backup' ||
    value === 'backup_retry' ||
    value === 'purge' ||
    value === 'cleanup' ||
    value === 'all'
  );
}

export const internalJobsRoutes = new Hono<{ Bindings: Env }>();

internalJobsRoutes.use(
  '*',
  rateLimit({ key: 'internal.jobs', max: 10, windowMs: 60_000 }),
);

internalJobsRoutes.post('/run', async (c) => {
  const secret = c.env.INTERNAL_JOB_SECRET;
  if (!secret) {
    throw Errors.forbidden('Endpoint job internal belum dikonfigurasi.');
  }
  const supplied = c.req.header('X-Internal-Job-Secret');
  if (!supplied || supplied !== secret) {
    throw Errors.forbidden('Akses endpoint job internal ditolak.');
  }
  const body = (await parseRequestJson<InternalJobInput>(c)) ?? {};
  const job = body.job;
  if (!isInternalJobName(job)) {
    throw Errors.validation('Field "job" tidak valid.');
  }
  const targetMonth =
    typeof body.target_month === 'string' ? body.target_month : undefined;

  const results: Record<string, unknown> = {};
  if (job === 'realtime' || job === 'all') {
    results.realtime = await runRealtimePublisherCronJob(c.env);
  }
  if (job === 'media' || job === 'all') {
    results.media = await runMediaCronJob(c.env);
  }
  if (job === 'backup' || job === 'all') {
    results.backup = await runMonthlyBackupKickoff(c.env, targetMonth ? { targetMonth } : {});
  }
  if (job === 'backup_retry') {
    results.backup_retry = await runBackupRetry(c.env, targetMonth ? { targetMonth } : {});
  }
  if (job === 'purge' || job === 'all') {
    results.purge = await runPurgeAfterBackup(c.env, targetMonth ? { targetMonth } : {});
  }
  if (job === 'cleanup' || job === 'all') {
    results.cleanup = await runCleanupFinishedJobs(c.env);
  }
  return success(c, { job, results });
});
