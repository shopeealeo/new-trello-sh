// apps/worker/src/http/rate-limit.ts
//
// Rate limit ringan berbasis in-memory map per Worker isolate. Dipakai
// sebagai soft guard untuk endpoint sensitif (`/auth/session`, internal
// jobs, upload). Hard limit yang benar-benar ketat disarankan via
// Cloudflare WAF / Rate Limiting Rules (lihat runbook).

import type { Context, MiddlewareHandler } from 'hono';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

const BUCKETS = new Map<string, Bucket>();

export interface RateLimitOptions {
  key: string;
  max: number;
  windowMs: number;
  /** Opsional: ekstrak identitas pemanggil untuk bucket yang lebih granular. */
  keyFromRequest?: (c: Context<{ Bindings: Env }>) => string;
}

function ipFromRequest(c: Context<{ Bindings: Env }>): string {
  return (
    c.req.header('CF-Connecting-IP') ??
    c.req.header('X-Forwarded-For') ??
    'unknown'
  );
}

export function rateLimit(
  options: RateLimitOptions,
): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const subject = options.keyFromRequest
      ? options.keyFromRequest(c)
      : ipFromRequest(c);
    const bucketKey = `${options.key}:${subject}`;
    const now = Date.now();
    const existing = BUCKETS.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      BUCKETS.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
    } else if (existing.count >= options.max) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      const err = Errors.validation(
        'Terlalu banyak permintaan. Silakan coba lagi nanti.',
        { retry_after_seconds: retryAfter },
      );
      err.details;
      c.res.headers.set('Retry-After', String(retryAfter));
      throw err;
    } else {
      existing.count += 1;
      BUCKETS.set(bucketKey, existing);
    }
    await next();
  };
}

/** Untuk test. */
export function __resetRateLimitBuckets(): void {
  BUCKETS.clear();
}
