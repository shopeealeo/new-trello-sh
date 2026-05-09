// apps/web/src/lib/config/env.ts
//
// Central env reader. All PUBLIC_* vars are bundled to the browser by Vite.
// We prefer dev-friendly fallbacks ONLY for non-sensitive fields, so a missing
// API key fails loud (instead of shipping a half-configured Firebase client).

const defaultAppName = 'New Trello';
const defaultApiBase = 'http://localhost:8787';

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
      `Konfigurasi env hilang: ${key}. Salin apps/web/.env.example ke apps/web/.env.local dan isi nilainya.`,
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

export function getApiBaseUrl(): string {
  return readPublic('PUBLIC_API_BASE_URL') ?? defaultApiBase;
}

export function getAppName(): string {
  return readPublic('PUBLIC_APP_NAME') ?? defaultAppName;
}
