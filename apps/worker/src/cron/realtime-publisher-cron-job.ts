// apps/worker/src/cron/realtime-publisher-cron-job.ts

import type { Env } from '../env.js';
import {
  isPublisherEnabled,
  publishPendingRealtimeOutbox,
} from '../realtime/outbox-publisher.js';
import { sendOperationalNotification } from '../notifications/operational-telegram-service.js';
import { realtimeErrorSummaryMessage } from '../notifications/notification-message-templates.js';

export function isRealtimeCronEnabled(env: Env): boolean {
  const master = (env.CRON_ENABLED ?? 'true').toLowerCase();
  if (master === 'false' || master === '0' || master === 'no') return false;
  const scoped = (env.CRON_REALTIME_PUBLISHER_ENABLED ?? 'true').toLowerCase();
  if (scoped === 'false' || scoped === '0' || scoped === 'no') return false;
  return isPublisherEnabled(env);
}

export async function runRealtimePublisherCronJob(env: Env): Promise<{
  total: number;
  published: number;
  failed: number;
  skipped: number;
}> {
  const summary = await publishPendingRealtimeOutbox(env);
  if (summary.failed > 0 || summary.skipped > 0) {
    await sendOperationalNotification(env, {
      type: 'realtime.error_summary',
      text: realtimeErrorSummaryMessage({
        published: summary.published,
        failed: summary.failed,
        skipped: summary.skipped,
      }),
      related_type: 'realtime_cron',
    });
  }
  return {
    total: summary.total,
    published: summary.published,
    failed: summary.failed,
    skipped: summary.skipped,
  };
}
