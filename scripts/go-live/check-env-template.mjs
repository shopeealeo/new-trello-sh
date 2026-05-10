#!/usr/bin/env node
// scripts/go-live/check-env-template.mjs
//
// Helper go-live Tahap 16.1. Script ini TIDAK membaca secret dari file
// mana pun. Tugasnya hanya memeriksa daftar nama env/secret yang
// diharapkan ada di environment operator, lalu mencetak mana yang belum
// terisi. Nilai secret tidak pernah dicetak ke stdout.
//
// Jalankan dari root repo:
//   npm run go-live:check
//   atau: node scripts/go-live/check-env-template.mjs

const WORKER_SECRETS = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_DATABASE_URL',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'IMGBB_API_KEY',
  'IMGBB_UPLOAD_URL',
  'IMAGEKIT_PUBLIC_KEY',
  'IMAGEKIT_PRIVATE_KEY',
  'IMAGEKIT_URL_ENDPOINT',
  'IMAGEKIT_UPLOAD_URL',
  'GAS_BACKUP_WEBAPP_URL',
  'GAS_BACKUP_SHARED_SECRET',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'INTERNAL_JOB_SECRET',
  'REALTIME_PUBLISHER_SECRET',
  'MEDIA_PROCESSOR_SECRET',
  'MASTER_ACCOUNT_EMAILS',
];

const WORKER_VARS_OPTIONAL = [
  'APP_ENV',
  'ALLOWED_ORIGINS',
  'TELEGRAM_NOTIFICATIONS_ENABLED',
  'TELEGRAM_DEDUPE_WINDOW_SECONDS',
  'PURGE_REQUIRE_BACKUP_VERIFIED',
  'MEDIA_PROVIDER_PRIMARY',
  'MEDIA_PROVIDER_FALLBACK',
  'MEDIA_MAX_FILE_SIZE_BYTES',
  'MEDIA_ALLOWED_MIME_TYPES',
  'MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY',
  'MEDIA_UPLOAD_MAX_RETRY_DAYS',
  'R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS',
  'REALTIME_PUBLISH_BATCH_SIZE',
  'REALTIME_MAX_ATTEMPTS',
  'REALTIME_PUBLISHER_ENABLED',
  'CRON_ENABLED',
  'CRON_REALTIME_PUBLISHER_ENABLED',
  'CRON_MEDIA_PROCESSOR_ENABLED',
  'CRON_BACKUP_ENABLED',
  'CRON_PURGE_ENABLED',
  'CRON_TELEGRAM_NOTIFICATIONS_ENABLED',
  'BACKUP_MAX_ATTEMPTS_PER_DAY',
  'BACKUP_MAX_RETRY_DAYS',
  'PURGE_MAX_ATTEMPTS_PER_DAY',
  'PURGE_MAX_RETRY_DAYS',
  'DATA_RETENTION_MODE',
  'RETENTION_MONTHS',
];

const PAGES_PUBLIC_ENV = [
  'PUBLIC_FIREBASE_API_KEY',
  'PUBLIC_FIREBASE_AUTH_DOMAIN',
  'PUBLIC_FIREBASE_PROJECT_ID',
  'PUBLIC_FIREBASE_DATABASE_URL',
  'PUBLIC_API_BASE_URL',
  'PUBLIC_APP_NAME',
  'PUBLIC_MEDIA_MAX_FILE_SIZE_BYTES',
  'PUBLIC_MEDIA_ALLOWED_MIME_TYPES',
];

function check(name) {
  const value = process.env[name];
  const ok = typeof value === 'string' && value.length > 0 && value !== 'REPLACE_ME';
  return { name, ok };
}

function printSection(title, list) {
  const rows = list.map(check);
  const ok = rows.filter((r) => r.ok).length;
  const missing = rows.filter((r) => !r.ok);
  console.log(`\n=== ${title} (${ok}/${rows.length} terisi) ===`);
  if (missing.length === 0) {
    console.log('  Semua nama env ditemukan di lingkungan lokal.');
    return 0;
  }
  for (const row of missing) {
    console.log(`  [ ] ${row.name}`);
  }
  return missing.length;
}

console.log('Tahap 16.1 — Pemeriksaan env template (tidak mencetak nilai secret).');
console.log('Scope pemeriksaan: env di shell lokal saat ini. Nilai di Cloudflare');
console.log('Worker Secret / Pages dashboard TIDAK terbaca dari sini.');

const missingWorker = printSection('Worker secrets (wrangler secret put)', WORKER_SECRETS);
const missingWorkerVars = printSection('Worker vars opsional', WORKER_VARS_OPTIONAL);
const missingPages = printSection('Cloudflare Pages PUBLIC_*', PAGES_PUBLIC_ENV);

console.log('\nCatatan: jika Anda belum mengisi env di shell lokal, itu wajar.');
console.log('Gunakan output ini hanya sebagai pengingat nama.');
const totalMissing = missingWorker + missingPages;
if (totalMissing > 0) {
  console.log(`\nMasih ${totalMissing} nama wajib yang belum terisi di shell lokal.`);
}
process.exit(0);
