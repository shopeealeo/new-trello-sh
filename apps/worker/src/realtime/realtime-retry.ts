// apps/worker/src/realtime/realtime-retry.ts
//
// Thin helper yang bisa dipasang di Scheduled handler nanti (Tahap 15).
// Pada Tahap 12 kami tidak mengaktifkan cron; file ini menyediakan fungsi
// yang dapat dipanggil manual dari endpoint internal atau test.

import type { Env } from '../env.js';
import {
  isPublisherEnabled,
  publishPendingRealtimeOutbox,
} from './outbox-publisher.js';
import type { PublishSummary } from './realtime-types.js';

export async function runRealtimePublisherOnce(env: Env): Promise<PublishSummary> {
  if (!isPublisherEnabled(env)) {
    return { total: 0, published: 0, failed: 0, skipped: 0 };
  }
  return publishPendingRealtimeOutbox(env);
}
