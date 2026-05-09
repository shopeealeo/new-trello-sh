// apps/worker/src/http/cors.ts
//
// Minimal, safe CORS middleware. Tahap 5 only serves JSON auth endpoints, so
// we allow the SvelteKit dev origin by default and support comma-separated
// whitelist via env. No wildcard in production.

import type { MiddlewareHandler } from 'hono';
import { getAllowedOrigins, isProduction, type Env } from '../env.js';

const DEV_DEFAULT_ORIGINS = ['http://localhost:5173'];

const ALLOWED_METHODS = 'GET,POST,PATCH,DELETE,OPTIONS';
const ALLOWED_HEADERS = 'Authorization,Content-Type,X-Requested-With';

export function corsMiddleware(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const origin = c.req.header('Origin') ?? '';
    const whitelist = getAllowedOrigins(c.env);
    const effectiveWhitelist =
      whitelist.length > 0
        ? whitelist
        : isProduction(c.env)
        ? []
        : DEV_DEFAULT_ORIGINS;

    const isAllowed = origin !== '' && effectiveWhitelist.includes(origin);

    if (c.req.method === 'OPTIONS') {
      // Preflight.
      const headers = new Headers();
      if (isAllowed) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
        headers.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
        headers.set('Access-Control-Max-Age', '600');
        headers.set('Vary', 'Origin');
      }
      return new Response(null, { status: 204, headers });
    }

    await next();

    // Decorate the response with CORS headers when origin is permitted.
    if (isAllowed) {
      c.res.headers.set('Access-Control-Allow-Origin', origin);
      c.res.headers.append('Vary', 'Origin');
    }
    return;
  };
}
