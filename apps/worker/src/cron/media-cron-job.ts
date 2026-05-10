// apps/worker/src/cron/media-cron-job.ts
//
// Penghubung antara scheduled handler dengan `runMediaProcessor` dari
// Tahap 14. Memastikan env flag dihormati dan summary kegagalan dikirim
// sebagai notifikasi Telegram bila perlu.

import type { Env } from '../env.js';
import { runMediaProcessor } from '../media/media-retry-service.js';
import { sendOperationalNotification } from '../notifications/operational-telegram-service.js';
import { mediaFailedSummaryMessage } from '../notifications/notification-message-templates.js';

export function isMediaCronEnabled(env: Env): boolean {
  const master = (env.CRON_ENABLED ?? 'true').toLowerCase();
  if (master === 'false' || master === '0' || master === 'no') return false;
  const scoped = (env.CRON_MEDIA_PROCESSOR_ENABLED ?? 'true').toLowerCase();
  return scoped !== 'false' && scoped !== '0' && scoped !== 'no';
}

export interface MediaCronSummary {
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  failed_final: number;
}

export async function runMediaCronJob(env: Env): Promise<MediaCronSummary> {
  const result = await runMediaProcessor({
    db: env.DB,
    ...(env.MEDIA_BUCKET !== undefined ? { bucket: env.MEDIA_BUCKET } : {}),
    env,
    maxJobs: 20,
  });
  const failedFinal = result.details.filter(
    (d) => d.status === 'failed_final',
  ).length;
  if (failedFinal > 0) {
    await sendOperationalNotification(env, {
      type: 'media.failed_summary',
      text: mediaFailedSummaryMessage({
        failed_final_count: failedFinal,
        failed_count: result.failed,
        succeeded_count: result.succeeded,
      }),
      related_type: 'media_cron',
    });
  }
  return {
    processed: result.processed,
    succeeded: result.succeeded,
    failed: result.failed,
    skipped: result.skipped,
    failed_final: failedFinal,
  };
}
