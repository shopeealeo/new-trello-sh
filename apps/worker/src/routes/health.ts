// apps/worker/src/routes/health.ts

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { success } from '../http/response.js';
import { nowMillis } from '../utils/time.js';

export const healthRoutes = new Hono<{ Bindings: Env }>();

healthRoutes.get('/', (c) =>
  success(c, {
    service: 'new-trello-worker',
    status: 'ok',
    timestamp: nowMillis(),
  }),
);
