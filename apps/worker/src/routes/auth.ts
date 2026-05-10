// apps/worker/src/routes/auth.ts

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { success } from '../http/response.js';
import { parseRequestJson } from '../utils/json.js';
import { rateLimit } from '../http/rate-limit.js';
import {
  createOrRefreshSession,
  getCurrentSession,
} from '../auth/session-service.js';
import { requireFirebaseAuth, type AuthVariables } from '../auth/auth-middleware.js';

export const authRoutes = new Hono<{
  Bindings: Env;
  Variables: AuthVariables;
}>();

authRoutes.use('*', requireFirebaseAuth());

/** POST /auth/session — create or refresh the session + optionally claim invites. */
authRoutes.post('/session', rateLimit({ key: 'auth.session', max: 20, windowMs: 60_000 }), async (c) => {
  const body = await parseRequestJson<{ claim_invitations?: unknown }>(c);
  const claimInvitations =
    body.claim_invitations === undefined ? true : Boolean(body.claim_invitations);

  const firebaseUser = c.get('firebaseUser');
  const payload = await createOrRefreshSession({
    env: c.env,
    firebaseUser,
    claimInvitations,
  });
  return success(c, payload);
});

/** GET /me — read-only session snapshot. */
authRoutes.get('/me', async (c) => {
  const firebaseUser = c.get('firebaseUser');
  const payload = await getCurrentSession({ env: c.env, firebaseUser });
  if (!payload) {
    throw Errors.sessionNotInitialized();
  }
  return success(c, payload);
});
