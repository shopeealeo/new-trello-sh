// apps/worker/src/cron/cron-dispatcher.ts
//
// Dispatcher utama scheduled handler. Dipanggil dari `index.ts` default
// export. Setiap ekspresi cron dipetakan ke satu atau lebih job. Semua job
// dijalankan dengan try/catch sehingga satu kegagalan tidak menjatuhkan
// yang lain.

import type { Env } from '../env.js';
import { isBackupEnabled, runBackupRetry, runMonthlyBackupKickoff } from '../backup/backup-job.js';
import { isPurgeEnabled, runPurgeAfterBackup } from '../purge/purge-job.js';
import { isMediaCronEnabled, runMediaCronJob } from './media-cron-job.js';
import {
  isRealtimeCronEnabled,
  runRealtimePublisherCronJob,
} from './realtime-publisher-cron-job.js';
import { runCleanupFinishedJobs } from './cleanup-job.js';
import { recordCronFinish, recordCronStart } from './cron-log-service.js';
import { sendOperationalNotification } from '../notifications/operational-telegram-service.js';
import { cronFailureMessage } from '../notifications/notification-message-templates.js';
import type { CronJobName, CronJobResult, ScheduledDispatchSummary } from './cron-types.js';
import { nowMillis } from '../utils/time.js';

export interface ScheduledEventLike {
  cron: string;
  scheduledTime?: number;
}

export function isCronMasterEnabled(env: Env): boolean {
  const v = (env.CRON_ENABLED ?? 'true').toLowerCase();
  return v !== 'false' && v !== '0' && v !== 'no';
}

const FIVE_MINUTE_CRON = '*/5 * * * *';
const MONTHLY_BACKUP_CRON = '0 18 1 * *';
const DAILY_RETRY_CRON = '0 19 * * *';
const PURGE_AFTER_BACKUP_CRON = '30 19 * * *';

export async function handleScheduled(
  event: ScheduledEventLike,
  env: Env,
): Promise<ScheduledDispatchSummary> {
  const summary: ScheduledDispatchSummary = {
    cron: event.cron,
    started_at: nowMillis(),
    finished_at: 0,
    jobs: [],
  };
  if (!isCronMasterEnabled(env)) {
    summary.finished_at = nowMillis();
    return summary;
  }

  switch (event.cron) {
    case FIVE_MINUTE_CRON:
      if (isRealtimeCronEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'realtime_publisher', event.cron, async () => {
            const r = await runRealtimePublisherCronJob(env);
            return r;
          }),
        );
      } else {
        summary.jobs.push(skippedJob('realtime_publisher'));
      }
      if (isMediaCronEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'media_processor', event.cron, async () => {
            return runMediaCronJob(env);
          }),
        );
      } else {
        summary.jobs.push(skippedJob('media_processor'));
      }
      break;

    case MONTHLY_BACKUP_CRON:
      if (isBackupEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'monthly_backup', event.cron, async () => {
            return runMonthlyBackupKickoff(env);
          }),
        );
      } else {
        summary.jobs.push(skippedJob('monthly_backup'));
      }
      break;

    case DAILY_RETRY_CRON:
      if (isBackupEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'daily_backup_retry', event.cron, async () => {
            return runBackupRetry(env);
          }),
        );
      } else {
        summary.jobs.push(skippedJob('daily_backup_retry'));
      }
      if (isPurgeEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'purge_after_backup', event.cron, async () => {
            return runPurgeAfterBackup(env);
          }),
        );
      } else {
        summary.jobs.push(skippedJob('purge_after_backup'));
      }
      break;

    case PURGE_AFTER_BACKUP_CRON:
      if (isPurgeEnabled(env)) {
        summary.jobs.push(
          await runJob(env, 'purge_after_backup', event.cron, async () => {
            return runPurgeAfterBackup(env);
          }),
        );
      } else {
        summary.jobs.push(skippedJob('purge_after_backup'));
      }
      summary.jobs.push(
        await runJob(env, 'cleanup_finished_jobs', event.cron, async () => {
          return runCleanupFinishedJobs(env);
        }),
      );
      break;

    default:
      // Ekspresi lain: tidak dipetakan; catat saja.
      summary.jobs.push(skippedJob('cleanup_finished_jobs'));
      break;
  }

  summary.finished_at = nowMillis();
  return summary;
}

function skippedJob(name: CronJobName): CronJobResult {
  return {
    name,
    status: 'skipped',
    durationMs: 0,
    metadata: { reason: 'disabled_by_env' },
  };
}

async function runJob<T>(
  env: Env,
  name: CronJobName,
  cronExpression: string,
  runFn: () => Promise<T>,
): Promise<CronJobResult> {
  const handle = await recordCronStart(env.DB, {
    name,
    cronExpression,
  });
  try {
    const result = await runFn();
    await recordCronFinish(env.DB, handle, {
      status: 'success',
      metadata: { result },
    });
    return {
      name,
      status: 'success',
      durationMs: nowMillis() - handle.startedAt,
      metadata: { result },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'cron_error';
    await recordCronFinish(env.DB, handle, {
      status: 'failed',
      errorMessage: message,
    });
    // Kirim Telegram jika operator-level notifications aktif.
    try {
      await sendOperationalNotification(env, {
        type: 'cron.failure',
        text: cronFailureMessage({
          cron: cronExpression,
          job: name,
          error_message: message,
        }),
        related_type: 'cron_run',
        related_id: handle.id,
      });
    } catch {
      // Tidak boleh mengakibatkan dispatcher crash.
    }
    return {
      name,
      status: 'failed',
      durationMs: nowMillis() - handle.startedAt,
      errorMessage: message,
    };
  }
}
