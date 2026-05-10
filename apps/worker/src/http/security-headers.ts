// apps/worker/src/http/security-headers.ts
//
// Tambahkan header keamanan standar ke response API. Tidak memakai CSP (CSP
// untuk frontend Cloudflare Pages diatur via static/_headers).

import type { MiddlewareHandler } from 'hono';
import type { Env } from '../env.js';

export function securityHeaders(): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    await next();
    const h = c.res.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (!h.has('X-Frame-Options')) h.set('X-Frame-Options', 'DENY');
    if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store');
    h.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  };
}
