// apps/web/src/hooks.server.ts
//
// SvelteKit server hooks. Menambahkan security headers ke setiap response.
// Cloudflare Pages dalam "Workers mode" (adapter-cloudflare menghasilkan
// _worker.js) mengabaikan file _headers statis — header harus diset di sini.

import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);

  // Security headers — setara dengan isi apps/web/_headers
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set(
    'Permissions-Policy',
    'camera=(self), microphone=(), geolocation=()',
  );
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload',
  );

  // Cache immutable assets (SvelteKit sudah set ini via adapter, tapi kita
  // pastikan non-immutable default ke no-cache).
  const path = event.url.pathname;
  if (path.startsWith('/_app/immutable/')) {
    response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (!response.headers.has('Cache-Control')) {
    response.headers.set('Cache-Control', 'no-cache');
  }

  return response;
};
