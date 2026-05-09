// apps/worker/src/realtime/firebase-service-account.ts
//
// Mengelola OAuth2 access token untuk service account Firebase. Worker
// menandatangani JWT assertion (RS256) dengan FIREBASE_PRIVATE_KEY, lalu
// menukarnya ke Google OAuth2 token endpoint untuk mendapat access_token yang
// dipakai Firebase RTDB REST API. Token di-cache selama masih valid.
//
// Dependency: `jose` (sudah terpasang dari Tahap 5).

import { SignJWT, importPKCS8 } from 'jose';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';

const RTDB_SCOPE =
  'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWT_ASSERTION_GRANT =
  'urn:ietf:params:oauth:grant-type:jwt-bearer';
const SAFETY_WINDOW_MS = 60_000;

interface CachedAccessToken {
  accessToken: string;
  expiresAtMillis: number;
}

let accessTokenCache: CachedAccessToken | null = null;

function normalizePrivateKey(raw: string): string {
  // Menerima key yang di-escape "\\n" (dari wrangler secret put) maupun yang
  // sudah memiliki newline asli. Hasil harus berupa PKCS#8 PEM.
  const unescaped = raw.includes('\\n') ? raw.replace(/\\n/g, '\n') : raw;
  return unescaped.trim();
}

/**
 * Bangun JWT self-signed untuk assertion ke Google OAuth2 token endpoint.
 * Bukan token Firebase user; tidak boleh dibagikan ke klien.
 */
async function buildServiceAccountJwt(env: Env, nowSeconds: number): Promise<string> {
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    throw Errors.internal('FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY belum dikonfigurasi.');
  }
  const privateKey = await importPKCS8(
    normalizePrivateKey(env.FIREBASE_PRIVATE_KEY),
    'RS256',
  );

  return await new SignJWT({ scope: RTDB_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(env.FIREBASE_CLIENT_EMAIL)
    .setSubject(env.FIREBASE_CLIENT_EMAIL)
    .setAudience(OAUTH_TOKEN_URL)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + 3600)
    .sign(privateKey);
}

/** Request access token dari Google. Return fresh token + expiry. */
export async function getFirebaseAccessToken(env: Env): Promise<CachedAccessToken> {
  const nowMs = Date.now();
  if (
    accessTokenCache !== null &&
    accessTokenCache.expiresAtMillis - SAFETY_WINDOW_MS > nowMs
  ) {
    return accessTokenCache;
  }

  const nowSeconds = Math.floor(nowMs / 1000);
  const assertion = await buildServiceAccountJwt(env, nowSeconds);

  const body = new URLSearchParams({
    grant_type: JWT_ASSERTION_GRANT,
    assertion,
  });

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw Errors.internal(
      `firebase.oauth.token_exchange_failed: HTTP ${res.status}${detail ? ` — ${detail.slice(0, 256)}` : ''}`,
    );
  }
  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
  };
  if (!json.access_token || typeof json.expires_in !== 'number') {
    throw Errors.internal('firebase.oauth.token_response_invalid');
  }
  accessTokenCache = {
    accessToken: json.access_token,
    expiresAtMillis: nowMs + json.expires_in * 1000,
  };
  return accessTokenCache;
}

/** Testing helper — reset cache supaya test tidak saling mempengaruhi. */
export function __resetAccessTokenCacheForTests(): void {
  accessTokenCache = null;
}
