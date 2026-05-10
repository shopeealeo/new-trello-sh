#!/usr/bin/env node
// scripts/go-live/print-secret-commands.mjs
//
// Cetak daftar perintah `wrangler secret put` untuk production/staging.
// Script TIDAK membaca nilai secret — hanya mencetak template perintah
// agar operator tinggal menjalankan satu per satu.

const ENV = process.env.TARGET_ENV === 'staging' ? 'staging' : 'production';

const WORKER_SECRETS = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_DATABASE_URL',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'IMGBB_API_KEY',
  'IMAGEKIT_PUBLIC_KEY',
  'IMAGEKIT_PRIVATE_KEY',
  'IMAGEKIT_URL_ENDPOINT',
  'GAS_BACKUP_WEBAPP_URL',
  'GAS_BACKUP_SHARED_SECRET',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'INTERNAL_JOB_SECRET',
  'REALTIME_PUBLISHER_SECRET',
  'MEDIA_PROCESSOR_SECRET',
  'MASTER_ACCOUNT_EMAILS',
];

console.log(`# Daftar perintah wrangler secret put untuk env=${ENV}.`);
console.log('# Jalankan satu per satu di terminal yang sudah `wrangler login`.');
console.log('# Script ini TIDAK menyimpan atau menampilkan nilai secret.');
console.log('');
for (const name of WORKER_SECRETS) {
  console.log(`npx wrangler secret put ${name} --env ${ENV}`);
}
console.log('');
console.log('# Verifikasi daftar secret (tanpa nilai) setelah semua diset:');
console.log(`npx wrangler secret list --env ${ENV}`);
