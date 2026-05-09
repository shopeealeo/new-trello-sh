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
