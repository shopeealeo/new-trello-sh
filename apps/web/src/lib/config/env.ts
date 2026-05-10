// apps/web/src/lib/config/env.ts
//
// Central env reader. All PUBLIC_* vars are bundled to the browser by Vite.
// There is NO silent fallback for PUBLIC_API_BASE_URL or PUBLIC_FIREBASE_*.
// A missing/invalid value throws with a Bahasa Indonesia message so that
// misconfiguration fails loud instead of silently hitting localhost in prod.

const defaultAppName = 'New Trello';

function readPublic(key: string): string | undefined {
  const value = (import.meta.env as Record<string, string | undefined>)[key];
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function readRequiredPublic(key: string): string {
  const value = readPublic(key);
  if (!value) {
    throw new Error(
      `Konfigurasi env hilang: ${key}. Set di Cloudflare Pages → Settings → Environment variables (Production) atau di apps/web/.env.local untuk dev.`,
    );
  }
  return value;
}

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  databaseURL: string;
}

export function getFirebaseConfig(): FirebasePublicConfig {
  return {
    apiKey: readRequiredPublic('PUBLIC_FIREBASE_API_KEY'),
    authDomain: readRequiredPublic('PUBLIC_FIREBASE_AUTH_DOMAIN'),
    projectId: readRequiredPublic('PUBLIC_FIREBASE_PROJECT_ID'),
    databaseURL: readRequiredPublic('PUBLIC_FIREBASE_DATABASE_URL'),
  };
}

function isLocalhostHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost')
  );
}

/**
 * URL Worker yang dipanggil dari browser. Wajib disediakan via env; tidak ada
 * fallback diam-diam. Jika halaman dibuka dari domain non-localhost tapi API
 * masih menunjuk ke localhost, kita gagal-keras supaya tidak ada bootstrap
 * sesi yang macet diam-diam di production.
 */
export function getApiBaseUrl(): string {
  const value = readRequiredPublic('PUBLIC_API_BASE_URL');

  if (typeof window !== 'undefined') {
    const pageHost = window.location.hostname;
    let apiHost = '';
    try {
      apiHost = new URL(value).hostname;
    } catch {
      throw new Error(
        `PUBLIC_API_BASE_URL bukan URL yang valid: ${value}. Perbaiki env Pages production.`,
      );
    }
    if (!isLocalhostHost(pageHost) && isLocalhostHost(apiHost)) {
      throw new Error(
        `PUBLIC_API_BASE_URL menunjuk ke localhost (${value}) padahal halaman diakses dari ${pageHost}. Set PUBLIC_API_BASE_URL ke URL Worker production.`,
      );
    }
  }

  return value;
}

export function getAppName(): string {
  return readPublic('PUBLIC_APP_NAME') ?? defaultAppName;
}
