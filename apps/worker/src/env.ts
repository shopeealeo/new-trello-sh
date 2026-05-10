// apps/worker/src/env.ts
//
// Bindings + vars exposed to the Worker. Keep this as the single source of
// truth for what env.X is allowed to be.

import type { D1Database, R2Bucket } from '@cloudflare/workers-types';

export interface Env {
  // --- Bindings ---
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;

  // --- Non-secret vars (wrangler.toml [vars]) ---
  APP_ENV?: string;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGINS?: string;

  // --- Secrets (wrangler secret put) ---
  // Present at runtime, absent in local dev unless .dev.vars is populated.
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_DATABASE_URL?: string;
  REALTIME_PUBLISHER_SECRET?: string;
  IMGBB_API_KEY?: string;
  IMAGEKIT_PUBLIC_KEY?: string;
  IMAGEKIT_PRIVATE_KEY?: string;
  IMAGEKIT_URL_ENDPOINT?: string;
  GAS_BACKUP_WEBAPP_URL?: string;
  GAS_BACKUP_SHARED_SECRET?: string;
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_PRIVATE_KEY?: string;
  GOOGLE_SHEETS_BACKUP_SPREADSHEET_ID?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  TELEGRAM_DEFAULT_CHAT_ID?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_BASE_URL?: string;
  IMGBB_UPLOAD_URL?: string;
  IMAGEKIT_UPLOAD_URL?: string;
  MEDIA_PROCESSOR_SECRET?: string;
  INTERNAL_JOB_SECRET?: string;
  MEDIA_PROVIDER_PRIMARY?: string;
  MEDIA_PROVIDER_FALLBACK?: string;
  MEDIA_MAX_FILE_SIZE_BYTES?: string;
  MEDIA_ALLOWED_MIME_TYPES?: string;

  // --- Non-secret retention / lifecycle knobs ---
  DATA_RETENTION_MODE?: string;
  RETENTION_MONTHS?: string;
  BACKUP_MAX_ATTEMPTS_PER_DAY?: string;
  BACKUP_MAX_RETRY_DAYS?: string;
  PURGE_MAX_ATTEMPTS_PER_DAY?: string;
  PURGE_MAX_RETRY_DAYS?: string;
  MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY?: string;
  MEDIA_UPLOAD_MAX_RETRY_DAYS?: string;
  R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS?: string;
  MASTER_ACCOUNT_EMAILS?: string;
  REALTIME_PUBLISHER_ENABLED?: string;
  REALTIME_PUBLISH_BATCH_SIZE?: string;
  REALTIME_MAX_ATTEMPTS?: string;
  CRON_ENABLED?: string;
  CRON_REALTIME_PUBLISHER_ENABLED?: string;
  CRON_MEDIA_PROCESSOR_ENABLED?: string;
  CRON_BACKUP_ENABLED?: string;
  CRON_PURGE_ENABLED?: string;
  CRON_TELEGRAM_NOTIFICATIONS_ENABLED?: string;
  TELEGRAM_NOTIFICATIONS_ENABLED?: string;
  TELEGRAM_DEDUPE_WINDOW_SECONDS?: string;
  PURGE_REQUIRE_BACKUP_VERIFIED?: string;
}

export function isProduction(env: Env): boolean {
  return (env.APP_ENV ?? 'development') === 'production';
}

export function getAllowedOrigins(env: Env): string[] {
  const raw = env.ALLOWED_ORIGINS ?? '';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
