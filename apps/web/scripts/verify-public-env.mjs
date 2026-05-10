#!/usr/bin/env node
// apps/web/scripts/verify-public-env.mjs
//
// Gate untuk `npm run build` di SvelteKit. Memastikan PUBLIC_* wajib ada
// sebelum Vite membundel ke browser. Tidak membaca/mencetak nilai, hanya
// memeriksa keberadaan + deteksi localhost saat context production.
//
// Dijalankan otomatis via script "prebuild". Di Cloudflare Pages dashboard,
// env CF_PAGES=1 diset oleh platform. Di dev lokal script ini juga akan
// membaca apps/web/.env.local (meniru Vite) sehingga tidak menghambat alur
// developer yang sudah menyiapkan env lokal.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(SCRIPT_DIR, '..');

// Urutan dotenv meniru Vite: .env.local menimpa .env.
const DOTENV_FILES = ['.env', '.env.local'];

function loadDotenv(file) {
  const abs = resolve(WEB_ROOT, file);
  if (!existsSync(abs)) return;
  const text = readFileSync(abs, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    // Jangan override env yang sudah ada di process (Cloudflare Pages /
    // operator set manual mengalahkan file).
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

for (const file of DOTENV_FILES) loadDotenv(file);

const REQUIRED = [
  'PUBLIC_FIREBASE_API_KEY',
  'PUBLIC_FIREBASE_AUTH_DOMAIN',
  'PUBLIC_FIREBASE_PROJECT_ID',
  'PUBLIC_FIREBASE_DATABASE_URL',
  'PUBLIC_API_BASE_URL',
];

const missing = REQUIRED.filter((key) => {
  const v = process.env[key];
  return v === undefined || v === null || String(v).trim() === '';
});

if (missing.length > 0) {
  console.error('[verify:env] env wajib kosong:');
  for (const key of missing) console.error(`  - ${key}`);
  console.error(
    'Set di Cloudflare Pages (Production / Preview) atau di apps/web/.env.local sebelum build.',
  );
  process.exit(1);
}

const apiUrl = String(process.env.PUBLIC_API_BASE_URL);
let apiHost = '';
try {
  apiHost = new URL(apiUrl).hostname;
} catch {
  console.error(
    `[verify:env] PUBLIC_API_BASE_URL bukan URL valid: ${apiUrl}. Pastikan formatnya https://...`,
  );
  process.exit(1);
}

const isProductionContext =
  process.env.CF_PAGES === '1' ||
  process.env.NODE_ENV === 'production' ||
  process.env.CONTEXT === 'production';

const isLocalhostApi = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(apiHost);

if (isProductionContext && isLocalhostApi) {
  console.error(
    `[verify:env] PUBLIC_API_BASE_URL menunjuk ke localhost (${apiUrl}) saat build production. Gagal-keras untuk mencegah frontend production memanggil localhost.`,
  );
  process.exit(1);
}

console.log('[verify:env] OK');
