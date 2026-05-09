// apps/worker/src/auth/auth-middleware.ts
//
// Extracts the Bearer token, verifies it, and stashes the normalized user on
// the Hono context for downstream handlers.

import type { MiddlewareHandler } from 'hono';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { verifyFirebaseIdToken, type VerifiedFirebaseUser } from './firebase-token.js';

export interface AuthVariables {
  firebaseUser: VerifiedFirebaseUser;
}

export function requireFirebaseAuth(): MiddlewareHandler<{
  Bindings: Env;
  Variables: AuthVariables;
}> {
  return async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    if (!header.startsWith('Bearer ')) {
      throw Errors.unauthorized();
    }
    const token = header.slice('Bearer '.length).trim();
    const user = await verifyFirebaseIdToken(token, c.env);
    c.set('firebaseUser', user);
    await next();
  };
}
