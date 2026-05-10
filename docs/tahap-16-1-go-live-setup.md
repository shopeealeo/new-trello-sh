# Tahap 16.1 — Go-Live Setup dan Production Verification

> Status: ✅ Siap dipakai. Dokumen ini adalah runbook konkret yang dipakai
> operator untuk menyiapkan resource produksi, mengisi secret, deploy, dan
> memverifikasi v1.0.0 sebelum tag. Tidak ada fitur baru. Tidak ada secret
> asli disimpan ke repo.

## 1. Ringkasan 16.1

- Tambahkan binding per-environment di `wrangler.toml` (staging + production)
  agar `wrangler deploy --env production` tidak kehilangan D1/R2/triggers.
- Tambah 3 helper script aman di `scripts/go-live/` plus npm script
  `go-live:check`, `go-live:commands`, `go-live:smoke` — semua tidak membaca
  atau mencetak nilai secret.
- Dokumentasi setup production end-to-end ada di file ini;
  runbook operasional tetap di `docs/production-runbook.md`.
- Tag `v1.0.0` BELUM dibuat dan tidak akan dibuat otomatis. Operator
  menandai setelah semua smoke test production hijau.

## 2. Resource production yang harus dibuat

| Resource | Wajib | Catatan |
| --- | --- | --- |
| Cloudflare account | ya | Worker Paid plan direkomendasikan untuk cron granular. |
| D1 `new-trello-prod` | ya | Dibuat via CLI. |
| R2 bucket `new-trello-media-prod` | ya | Private. |
| Worker `new-trello-worker-production` | ya | Deploy dengan `--env production`. |
| Cloudflare Pages project | ya | Connect GitHub repo. |
| Firebase project | ya | Auth Google + Realtime Database. |
| Firebase service account | ya | Untuk publisher RTDB. |
| Google Sheet + Apps Script Web App | ya | Arsip backup. |
| Telegram bot + chat/group/channel | ya | Operational notification. |
| ImgBB API key | ya | Provider primary. |
| ImageKit key set | ya | Provider fallback. |

## 3. Secret checklist (isi oleh operator — tidak di repo)

Worker secrets via `wrangler secret put ... --env production`:

- [ ] FIREBASE_PROJECT_ID
- [ ] FIREBASE_DATABASE_URL
- [ ] FIREBASE_CLIENT_EMAIL
- [ ] FIREBASE_PRIVATE_KEY
- [ ] IMGBB_API_KEY
- [ ] IMAGEKIT_PUBLIC_KEY
- [ ] IMAGEKIT_PRIVATE_KEY
- [ ] IMAGEKIT_URL_ENDPOINT
- [ ] GAS_BACKUP_WEBAPP_URL
- [ ] GAS_BACKUP_SHARED_SECRET
- [ ] TELEGRAM_BOT_TOKEN
- [ ] TELEGRAM_CHAT_ID
- [ ] INTERNAL_JOB_SECRET
- [ ] REALTIME_PUBLISHER_SECRET
- [ ] MEDIA_PROCESSOR_SECRET
- [ ] MASTER_ACCOUNT_EMAILS

Cloudflare Pages env production (frontend, semua PUBLIC_* boleh dibaca
browser):

- [ ] PUBLIC_FIREBASE_API_KEY
- [ ] PUBLIC_FIREBASE_AUTH_DOMAIN
- [ ] PUBLIC_FIREBASE_PROJECT_ID
- [ ] PUBLIC_FIREBASE_DATABASE_URL
- [ ] PUBLIC_API_BASE_URL (URL Worker production, contoh
      `https://new-trello-worker-production.<akun>.workers.dev` atau
      custom domain)
- [ ] PUBLIC_APP_NAME = "New Trello"
- [ ] PUBLIC_MEDIA_MAX_FILE_SIZE_BYTES = 10485760
- [ ] PUBLIC_MEDIA_ALLOWED_MIME_TYPES = image/jpeg,image/png,image/webp,image/gif

Gate build: script `apps/web/scripts/verify-public-env.mjs` dijalankan
otomatis via `prebuild` di `apps/web/package.json`. Jika salah satu env
wajib di atas kosong, build Pages akan gagal dengan pesan Bahasa Indonesia
— bukan diam-diam sukses lalu gagal di runtime.

Jalankan `npm run go-live:check` di shell lokal untuk memeriksa nama env
yang belum diisi (tidak pernah membaca nilainya).

## 4. Cloudflare D1 setup

```bash
# Dari root repo
npx wrangler login            # sekali, jika belum.
npx wrangler whoami           # verifikasi akun dan account_id.

npx wrangler d1 create new-trello-prod
# → Catat database_id output. Paste ke:
#   apps/worker/wrangler.toml  [[env.production.d1_databases]] database_id

npx wrangler d1 execute new-trello-prod --remote \
  --file=migrations/0001_init.sql
npx wrangler d1 execute new-trello-prod --remote \
  --file=migrations/0002_media_chat_routing.sql

# Verifikasi tabel inti
npx wrangler d1 execute new-trello-prod --remote \
  --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

## 5. Cloudflare R2 setup

```bash
npx wrangler r2 bucket create new-trello-media-prod
# Verifikasi
npx wrangler r2 bucket list | grep new-trello-media-prod
```

`wrangler.toml` sudah memuat:

```toml
[[env.production.r2_buckets]]
binding = "MEDIA_BUCKET"
bucket_name = "new-trello-media-prod"
```

Tidak perlu mengubah apa pun setelah bucket dibuat.

## 6. Worker deploy

```bash
# Preflight
npm run typecheck:worker
npm run test:worker
npm run build:worker       # dry-run default

# Dry-run spesifik production
npx wrangler deploy --env production --dry-run

# Deploy nyata
npx wrangler deploy --env production

# Cek setelah deploy
npx wrangler tail --env production        # streaming log
```

Cetak daftar perintah `wrangler secret put` sebagai template:

```bash
npm run go-live:commands         # default production
TARGET_ENV=staging npm run go-live:commands
```

Set tiap secret satu per satu sesuai output. Wrangler akan meminta
nilainya di stdin; nilai tidak pernah ditulis ke disk.

Verifikasi daftar secret (hanya nama, bukan nilai):

```bash
npx wrangler secret list --env production
```

## 7. Cloudflare Pages deploy

Via dashboard (direkomendasikan):

1. Cloudflare → Pages → Create a project → Connect to Git.
2. Pilih repo `new-trello`, production branch `main`.
3. Build settings:
   - Framework preset: `SvelteKit`.
   - Build command: `npm run build:web`.
   - Build output directory: `apps/web/.svelte-kit/cloudflare` (dihasilkan
     `@sveltejs/adapter-cloudflare` yang dikonfigurasi di
     `apps/web/svelte.config.js`).
   - Root directory: `/` (monorepo root, biarkan default).
4. Environment variables production: isi seluruh `PUBLIC_*` pada checklist
   di atas. Jangan letakkan secret private.
5. Setelah deploy pertama sukses, tambahkan custom domain (opsional):
   `app.newtrello.example`. Jangan lupa menambahkan domain itu ke
   Authorized domains Firebase Auth.

## 8. Firebase Auth setup

- Firebase console → Authentication → Sign-in method → enable
  **Google**.
- Authentication → Settings → Authorized domains: tambahkan domain
  Cloudflare Pages production + staging + `localhost` (bila dev perlu).
- Project Settings → Service accounts → Generate new private key untuk
  Worker publisher. Salin `client_email` dan `private_key` ke secret
  Worker (`FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`).
- Copy `FIREBASE_DATABASE_URL` dari Realtime Database dashboard (tanpa
  path `.json`).
- Untuk Master Account pertama, set `MASTER_ACCOUNT_EMAILS` (comma
  separated) lalu seed database (bab 15).

## 9. Firebase RTDB rules deploy

Pilih salah satu cara.

### A. Firebase CLI (disarankan)

```bash
# Instal sekali: npm install -g firebase-tools
firebase login
firebase --project <FIREBASE_PROJECT_ID> \
  database:update / docs/firebase-rtdb-rules-production.json
```

### B. Firebase Console manual

1. Buka Realtime Database → Rules.
2. Paste isi `docs/firebase-rtdb-rules-production.json`.
3. Publish.

Setelah deploy:

- Read `/events/...` hanya bila index `/access/...` = true.
- Client **tidak bisa** menulis apa pun.
- `/access` tidak terbaca/tertulis oleh klien.

## 10. RTDB access index sync

Setelah migrasi D1 dan setidaknya satu workspace/board dibuat:

```bash
curl -X POST "$WORKER_URL/internal/realtime/sync-access-index" \
  -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"scope":"all"}'
```

Ulangi setelah perubahan membership massal. Untuk rutin harian,
runbook Anda bisa men-schedule cron operator atau mengandalkan pemicu
manual setelah perubahan penting.

## 11. ImgBB setup

- Daftar di https://api.imgbb.com/, ambil API key.
- `npx wrangler secret put IMGBB_API_KEY --env production`.
- Opsional: `npx wrangler secret put IMGBB_UPLOAD_URL --env production`
  bila perlu override default.

## 12. ImageKit setup

- Daftar di https://imagekit.io/, buat project.
- Dapatkan `Public Key`, `Private Key`, `URL Endpoint`.
- Set secret:
  ```bash
  npx wrangler secret put IMAGEKIT_PUBLIC_KEY --env production
  npx wrangler secret put IMAGEKIT_PRIVATE_KEY --env production
  npx wrangler secret put IMAGEKIT_URL_ENDPOINT --env production
  ```

## 13. Telegram setup

1. Chat dengan @BotFather → `/newbot` → dapatkan token
   `<id>:<token>`.
2. Buat group/channel operator. Tambahkan bot sebagai member. Jika
   channel, jadikan admin agar bisa memposting.
3. Dapatkan `chat_id`:
   - Group: buka chat via `https://web.telegram.org`, `chat_id` di URL.
   - Atau gunakan `https://api.telegram.org/bot<TOKEN>/getUpdates` setelah
     mengirim satu pesan.
4. Set secret:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN --env production
   npx wrangler secret put TELEGRAM_CHAT_ID --env production
   ```
5. (Opsional) tuning env vars:
   - `TELEGRAM_NOTIFICATIONS_ENABLED=true`
   - `TELEGRAM_DEDUPE_WINDOW_SECONDS=600`

## 14. Google Apps Script setup

Langkah penuh ada di `docs/google-apps-script-backup-webapp.md`. Ringkasan:

1. Buat Google Sheet `New Trello Backup`.
2. Extensions → Apps Script. Paste
   `scripts/google-apps-script/backup-webapp.gs`.
3. Project Settings → Script properties:
   - `BACKUP_SHARED_SECRET` (random, cocokkan dengan
     `GAS_BACKUP_SHARED_SECRET` Worker).
   - `SPREADSHEET_ID` (ID spreadsheet).
4. Deploy → New deployment → Web app:
   - Execute as: Me.
   - Who has access: Anyone with the link.
5. Salin URL Web App:
   ```bash
   npx wrangler secret put GAS_BACKUP_WEBAPP_URL --env production
   npx wrangler secret put GAS_BACKUP_SHARED_SECRET --env production
   ```

## 15. Master account seed

Set env `MASTER_ACCOUNT_EMAILS` (comma separated) sebelum seed.

```bash
# Print-only (aman)
MASTER_ACCOUNT_EMAILS="admin@contoh.id,founder@contoh.id" \
  npm run seed:master

# Eksekusi di D1 production (hati-hati)
MASTER_ACCOUNT_EMAILS="admin@contoh.id" \
  npm run seed:master -- --execute --remote
```

`scripts/seed-master-accounts.mjs` menghasilkan SQL `INSERT ... ON
CONFLICT DO NOTHING`, jadi aman dijalankan berulang.

Alternatif SQL manual:

```bash
npx wrangler d1 execute new-trello-prod --remote --command \
  "INSERT INTO master_accounts (id, email, status, created_at, updated_at) VALUES ('<uuid>','<email>','active',strftime('%s','now')*1000,strftime('%s','now')*1000) ON CONFLICT(email) DO NOTHING"
```

## 16. Smoke test checklist (manual, berurutan)

Setelah Worker + Pages + Firebase siap, jalankan dalam urutan:

1. Buka frontend production → login Google → dashboard terbuka. Jika
   akun tidak termasuk master dan belum diundang, muncul halaman
   "Akun Anda belum diundang".
2. Buat ruang kerja baru (butuh akun master).
3. Buat papan di dalam ruang kerja tersebut.
4. Buat daftar + kartu.
5. Drag kartu antar daftar. Tidak ada spinner; kartu pindah instan.
6. Buka tab kedua atau perangkat kedua dengan user yang juga punya akses
   board. Pastikan perubahan muncul realtime.
7. Buka kartu (klik), unggah gambar dari pilih berkas dan dari kamera
   (HP). Pratinjau "Sementara" muncul.
8. Jalankan `POST /internal/media/process` (lihat
   `npm run go-live:smoke`). Pratinjau berubah menjadi "Sumber final"
   dengan URL ImgBB/ImageKit.
9. Buat komentar kartu. Pastikan tersimpan di D1.
10. Buka Riwayat Aktivitas papan: entry baru muncul.
11. Tekan `Ctrl+K` / `⌘K`: Pusat Perintah membuka, cari papan/kartu.
12. Jalankan `POST /internal/jobs/run` job=`backup` manual. Tunggu,
    lalu periksa Google Sheet dan tabel `backup_runs`.
13. Jalankan job=`purge`. Akan di-skip kalau `backup_verified=0`;
    sukses kalau verified.
14. Periksa Telegram chat: pesan backup.started/success dan purge
    muncul. Dedupe: jalankan ulang backup dalam 10 menit, pesan kedua
    tidak terkirim (status=skipped, error=deduped).
15. Cloudflare dashboard → Workers → Cron Triggers: 4 ekspresi
    terdaftar aktif.
16. Tunggu 5–10 menit, query `cron_job_runs` untuk memastikan cron
    `*/5 * * * *` berjalan.
17. Security smoke test: coba `POST /internal/jobs/run` tanpa header
    secret — harus 403.

Cetak daftar detail dengan:

```bash
WORKER_URL="https://<worker-domain>" npm run go-live:smoke
```

## 17. Backup/purge verification

- `backup_runs.backup_verified` harus `1` sebelum purge produksi.
- Jika respons GAS tidak berisi `sheets[].row_count`, `backup_verified`
  tetap 0. Akibatnya purge aman di-skip. Perbaiki template GAS sebelum
  mencoba purge lagi.
- Manual cross-check: buka sheet `{table_name}_{YYYY-MM}` dan
  bandingkan jumlah baris dengan `backup_items.row_count`.

## 18. Media verification

- SVG: harus ditolak (Worker validasi MIME + magic bytes).
- File > 10 MB: ditolak.
- File JPG/PNG/WebP/GIF: diterima.
- R2 tidak boleh publik. Akses via proxy Worker
  `/attachments/:id/file` dengan Bearer token.
- Delete lampiran = soft delete (deleted_at terisi, status=deleted).

## 19. Realtime verification

- Access index `/access/workspaces/{ws}/{uid} = true` harus ada setelah
  sync.
- Rules produksi menolak read `/events/...` kalau index kosong.
- Client tidak bisa menulis ke `/events/...` atau `/access/...`.
- Test dua tab/browser: perubahan muncul <5 detik.

## 20. Security verification

- `CORS`: hanya origin Pages production (cek `ALLOWED_ORIGINS`).
- `/internal/*` tanpa secret → 403 / 401.
- Rate limit aktif: panggil `/auth/session` 21 kali cepat dari IP sama →
  permintaan ke-21 dapat 400 dengan pesan Bahasa Indonesia.
- Security headers respon API: `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`,
  `Cache-Control: no-store`.
- Frontend `_headers`: HSTS, nosniff, X-Frame-Options DENY.
- Secret scan repo (`grep -R 'PRIVATE KEY-----' ...`) bersih.

## 21. Kapan boleh tag v1.0.0

Semua checklist di bab 16–20 harus hijau **sekaligus**:

- Login, Kanban, realtime, komentar, aktivitas, command center.
- Media upload, ImgBB canonical, R2 hapus terjadwal.
- Backup sukses + `backup_verified=1` + purge sukses.
- Telegram notif sampai + dedupe terbukti.
- Cron aktif dan `cron_job_runs` punya row sukses.
- Security header + rate limit + CORS whitelist benar.

Tag:

```bash
git tag -a v1.0.0 -m "New Trello v1.0.0 production verified"
git push origin v1.0.0
```

## 22. Kapan TIDAK BOLEH tag v1.0.0

- Ada test / build gagal.
- `backup_verified` tidak pernah naik ke 1.
- RTDB rules produksi belum di-deploy (client masih bisa read broad).
- Internal endpoint menerima request tanpa secret.
- Secret asli ter-commit ke repo (batalkan segera + rotasi).
- Cron tidak terdeteksi berjalan di dashboard.
- Frontend error saat login Google karena domain belum authorized.

## 23. Troubleshooting

| Gejala | Penyebab tersangka | Langkah |
| --- | --- | --- |
| Pages build gagal (`PUBLIC_API_BASE_URL`) | Env belum diisi | Set di Pages dashboard |
| `POST /auth/session` 401 | ID token tidak valid / domain belum authorized | Cek Firebase Auth Authorized domains |
| Realtime diam | Access index kosong | Jalankan `/internal/realtime/sync-access-index` |
| Upload 502 | ImgBB + ImageKit dua-duanya gagal | Cek API key, rotasi, ulangi job media |
| `backup_runs failed_final` | GAS quota / secret salah | Rotasi shared secret, retry |
| Purge tidak jalan | `backup_verified=0` | Perbaiki GAS sheets row_count, retry backup |
| Telegram pesan tidak masuk | Bot belum di group / chat_id salah | Tambah bot ke group, update secret |
| Cron tidak muncul | Deploy belum include triggers | Deploy ulang `wrangler deploy --env production` |

## Script helper (aman, tanpa secret)

```bash
npm run go-live:check        # print env yang belum ada di shell
npm run go-live:commands     # print perintah wrangler secret put
WORKER_URL=https://... npm run go-live:smoke  # print urutan smoke test
```

Semua script di atas **tidak pernah** menulis atau membaca nilai secret.
