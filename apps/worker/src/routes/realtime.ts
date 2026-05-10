// apps/worker/src/routes/realtime.ts
//
// Internal endpoint yang melakukan publish batch outbox ke Firebase RTDB.
// Proteksi: header X-Realtime-Publisher-Secret harus cocok dengan
// REALTIME_PUBLISHER_SECRET (wrangler secret). Endpoint ini tidak memakai
// Firebase user auth — memang ditujukan untuk cron/internal tooling.

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { success } from '../http/response.js';
import { ApiError } from '../http/errors.js';
import { publishPendingRealtimeOutbox } from '../realtime/outbox-publisher.js';
import { syncRealtimeAccessIndex } from '../realtime/realtime-access-index-service.js';
import { parseRequestJson } from '../utils/json.js';

export const realtimeRoutes = new Hono<{ Bindings: Env }>();

realtimeRoutes.post('/publish', async (c) => {
  const configured = c.env.REALTIME_PUBLISHER_SECRET;
  const provided = c.req.header('X-Realtime-Publisher-Secret');
  if (!configured || configured === 'REPLACE_ME' || !provided || provided !== configured) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Akses publisher realtime ditolak.');
  }

  const summary = await publishPendingRealtimeOutbox(c.env);
  return success(c, summary);
});

realtimeRoutes.post('/sync-access-index', async (c) => {
  const configured = c.env.INTERNAL_JOB_SECRET;
  const provided = c.req.header('X-Internal-Job-Secret');
  if (!configured || configured === 'REPLACE_ME' || !provided || provided !== configured) {
    throw new ApiError(
      401,
      'UNAUTHORIZED',
      'Akses sinkronisasi index RTDB ditolak.',
    );
  }
  // Body diabaikan saat ini — selalu full sync. Field `scope` disiapkan
  // untuk varian per-workspace/per-board di iterasi berikutnya.
  await parseRequestJson(c);
  const summary = await syncRealtimeAccessIndex(c.env);
  return success(c, summary);
});

