// apps/worker/src/http/__tests__/rate-limit.test.ts

import { afterEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { ApiError } from '../errors.js';
import { __resetRateLimitBuckets, rateLimit } from '../rate-limit.js';

afterEach(() => {
  __resetRateLimitBuckets();
});

describe('rateLimit middleware', () => {
  it('mengizinkan hingga max lalu menolak', async () => {
    const app = new Hono();
    app.use('*', rateLimit({ key: 'test.limit', max: 2, windowMs: 60_000 }));
    app.get('/ping', (c) => c.text('ok'));
    app.onError((err, c) => {
      if (err instanceof ApiError) {
        return c.json({ ok: false, error: { code: err.code, message: err.message } }, err.status);
      }
      return c.text('internal', 500);
    });

    const headers = { 'CF-Connecting-IP': '1.2.3.4' };
    const r1 = await app.request('/ping', { headers });
    expect(r1.status).toBe(200);
    const r2 = await app.request('/ping', { headers });
    expect(r2.status).toBe(200);
    const r3 = await app.request('/ping', { headers });
    expect(r3.status).toBe(400);
    const body = (await r3.json()) as { error: { message: string } };
    expect(body.error.message).toContain('Terlalu banyak permintaan');
    expect(r3.headers.get('Retry-After')).not.toBeNull();
  });

  it('bucket per IP terpisah', async () => {
    const app = new Hono();
    app.use('*', rateLimit({ key: 'test.limit', max: 1, windowMs: 60_000 }));
    app.get('/ping', (c) => c.text('ok'));
    app.onError((err, c) => {
      if (err instanceof ApiError) {
        return c.json({ ok: false, error: { code: err.code, message: err.message } }, err.status);
      }
      return c.text('internal', 500);
    });
    const a1 = await app.request('/ping', { headers: { 'CF-Connecting-IP': '1.1.1.1' } });
    expect(a1.status).toBe(200);
    const b1 = await app.request('/ping', { headers: { 'CF-Connecting-IP': '2.2.2.2' } });
    expect(b1.status).toBe(200);
    const a2 = await app.request('/ping', { headers: { 'CF-Connecting-IP': '1.1.1.1' } });
    expect(a2.status).toBe(400);
  });
});
