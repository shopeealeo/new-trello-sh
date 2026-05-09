// apps/worker/src/routes/media.ts
//
// Internal endpoint untuk menjalankan `media_delivery_jobs`. Diproteksi
// header `X-Media-Processor-Secret`. Tidak dilindungi `requireFirebaseAuth`
// karena dipanggil oleh cron / operator internal di Tahap 15.

import { Hono } from 'hono';
import { validateMediaProcessRequest } from '@new-trello/shared';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { success } from '../http/response.js';
import { parseRequestJson } from '../utils/json.js';
import { runMediaProcessor } from '../media/media-retry-service.js';

export const mediaRoutes = new Hono<{ Bindings: Env }>();

mediaRoutes.post('/process', async (c) => {
  const secret = c.env.MEDIA_PROCESSOR_SECRET;
  if (!secret) {
    throw Errors.forbidden('Pemroses media belum dikonfigurasi.');
  }
  const supplied = c.req.header('X-Media-Processor-Secret');
  if (!supplied || supplied !== secret) {
    throw Errors.forbidden('Akses pemroses media ditolak.');
  }
  const body = await parseRequestJson(c);
  const input = validateMediaProcessRequest(body);
  const summary = await runMediaProcessor({
    db: c.env.DB,
    ...(c.env.MEDIA_BUCKET !== undefined ? { bucket: c.env.MEDIA_BUCKET } : {}),
    env: c.env,
    ...(input.max_jobs !== undefined ? { maxJobs: input.max_jobs } : {}),
    ...(input.attachment_id !== undefined ? { attachmentId: input.attachment_id } : {}),
    ...(input.job_type !== undefined ? { jobType: input.job_type } : {}),
  });
  return success(c, summary);
});
