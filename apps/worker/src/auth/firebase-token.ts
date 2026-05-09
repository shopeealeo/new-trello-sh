// apps/worker/src/auth/firebase-token.ts
//
// Verifies a Firebase ID token without relying on the Firebase Admin SDK.
// We fetch Google's public x509 certificates, convert the matching cert to a
// PEM, import it as a SubtleCrypto public key and let `jose.jwtVerify` do the
// heavy lifting. Keys are cached in memory per Worker isolate respecting the
// Cache-Control max-age returned by Google.
//
// Why not the JWKS endpoint?
//   `jose.createRemoteJWKSet()` expects a standard JWKS JSON. Firebase instead
//   publishes an object `{ kid: "<PEM>" }` at the URL below. We parse it once
//   per isolate, cache until Google's max-age expires, and reuse.

import { importX509, jwtVerify, type JWTPayload } from 'jose';
import { Errors } from '../http/errors.js';
import { normalizeEmail } from '../utils/email.js';
import type { Env } from '../env.js';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCacheEntry {
  keys: Record<string, string>; // kid -> PEM string
  expiresAt: number;             // unix millis
}

let certCache: CertCacheEntry | null = null;

async function getCerts(): Promise<CertCacheEntry> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache;
  }

  const res = await fetch(FIREBASE_CERTS_URL, { cf: { cacheTtl: 60 } });
  if (!res.ok) {
    throw Errors.invalidToken();
  }
  const body = (await res.json()) as Record<string, string>;

  // Respect Cache-Control: max-age to know when to refresh. Fall back to 1h.
  const cacheControl = res.headers.get('cache-control') ?? '';
  const match = /max-age=(\d+)/.exec(cacheControl);
  const maxAgeSeconds = match?.[1] ? Number(match[1]) : 3600;
  const safeMaxAge = Number.isFinite(maxAgeSeconds) ? Math.max(60, maxAgeSeconds) : 3600;

  certCache = {
    keys: body,
    expiresAt: now + safeMaxAge * 1000,
  };
  return certCache;
}

export interface VerifiedFirebaseUser {
  firebaseUid: string;
  email: string;           // normalized lowercase
  emailVerified: boolean;
  displayName: string | null;
  photoUrl: string | null;
  provider: 'google';
  issuedAt: number;        // unix millis
  expiresAt: number;       // unix millis
}

interface FirebaseJwtPayload extends JWTPayload {
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  user_id?: string;
  firebase?: {
    sign_in_provider?: string;
    identities?: Record<string, unknown>;
  };
}

function extractKid(token: string): string {
  const [headerB64] = token.split('.');
  if (!headerB64) throw Errors.invalidToken();
  try {
    const json = atob(headerB64.replace(/-/g, '+').replace(/_/g, '/'));
    const header = JSON.parse(json) as { kid?: string; alg?: string };
    if (!header.kid || header.alg !== 'RS256') {
      throw new Error('bad-header');
    }
    return header.kid;
  } catch {
    throw Errors.invalidToken();
  }
}

/**
 * Verify a Firebase ID token. On success, returns a normalised user payload.
 * On failure, throws a typed `ApiError` with a user-facing Bahasa Indonesia
 * message. No SQL side-effects here.
 */
export async function verifyFirebaseIdToken(
  token: string,
  env: Env,
): Promise<VerifiedFirebaseUser> {
  if (!token || typeof token !== 'string') throw Errors.invalidToken();
  if (!env.FIREBASE_PROJECT_ID || env.FIREBASE_PROJECT_ID === 'REPLACE_ME') {
    // Mis-configuration is a server error, not a token error.
    throw Errors.internal('FIREBASE_PROJECT_ID not configured');
  }

  const kid = extractKid(token);
  const { keys } = await getCerts();
  const pem = keys[kid];
  if (!pem) {
    // Key may have just rotated; bust the cache once and retry.
    certCache = null;
    const retry = await getCerts();
    if (!retry.keys[kid]) throw Errors.invalidToken();
  }

  const publicKey = await importX509((certCache?.keys[kid] ?? keys[kid])!, 'RS256');

  let payload: FirebaseJwtPayload;
  try {
    const result = await jwtVerify<FirebaseJwtPayload>(token, publicKey, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      audience: env.FIREBASE_PROJECT_ID,
      algorithms: ['RS256'],
    });
    payload = result.payload;
  } catch (err) {
    // jose throws JWTExpired for expired tokens; surface a clearer error.
    const message = err instanceof Error ? err.message : '';
    if (message.toLowerCase().includes('"exp"')) {
      throw Errors.tokenExpired();
    }
    throw Errors.invalidToken();
  }

  const sub = payload.sub;
  if (!sub) throw Errors.invalidToken();

  const email = typeof payload.email === 'string' ? payload.email : '';
  if (!email) throw Errors.invalidToken();

  if (payload.email_verified !== undefined && payload.email_verified !== true) {
    throw Errors.emailNotVerified();
  }

  const provider = payload.firebase?.sign_in_provider;
  if (provider && provider !== 'google.com') {
    throw Errors.providerNotAllowed();
  }

  const iat = typeof payload.iat === 'number' ? payload.iat * 1000 : Date.now();
  const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now() + 3600_000;

  return {
    firebaseUid: sub,
    email: normalizeEmail(email),
    emailVerified: payload.email_verified !== undefined ? payload.email_verified : true,
    displayName: typeof payload.name === 'string' ? payload.name : null,
    photoUrl: typeof payload.picture === 'string' ? payload.picture : null,
    provider: 'google',
    issuedAt: iat,
    expiresAt: exp,
  };
}

/** Testing helper — clears the in-memory certificate cache. Not used at runtime. */
export function __resetFirebaseCertCacheForTests(): void {
  certCache = null;
}
