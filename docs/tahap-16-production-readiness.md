# Tahap 16 — Production Readiness dan Release v1.0.0

> Status: ✅ Selesai.
>
> Tahap terakhir roadmap utama. Menyelesaikan keputusan deployment, hardening
> RTDB, rate limiting ringan, Telegram dedupe, verifikasi backup, cleanup
> yang akurat, plus runbook operasi dan release notes. Tidak menambah fitur
> Kanban baru dan tidak mengubah schema D1.

---

## 1. Ringkasan Tahap 16

- Keputusan hosting: **Cloudflare Pages** untuk frontend, Cloudflare
  Workers untuk backend, D1 untuk database, R2 untuk media staging,
  Firebase Auth + RTDB untuk identitas + signaling, Google Apps Script
  Web App untuk arsip ke Google Sheets, Telegram Bot untuk notifikasi
  operasional.
- Worker: tambah `securityHeaders()` global, `rateLimit()` ringan untuk
  endpoint sensitif, endpoint `/internal/realtime/sync-access-index` +
  service builder index RTDB dari D1, verifikasi backup per-tabel,
  `cleanup-job` mengembalikan jumlah baris yang akurat.
- Frontend: `apps/web/_headers` memasang header keamanan untuk
  Cloudflare Pages. Adapter wajib `@sveltejs/adapter-cloudflare` (lihat
  `apps/web/svelte.config.js`); `_headers` diletakkan di root proyek Svelte
  (`apps/web/`) sesuai persyaratan adapter, bukan di `static/`.
- RTDB rules produksi (`docs/firebase-rtdb-rules-production.json`)
  memeriksa index `/access/...` untuk gate read event.
- Telegram operational: dedupe window default 10 menit per kombinasi
  `message_type + related_type + related_id + chat_id`; `backup.failed_final`
  selalu lolos dedupe.
- Purge wajib `backup_verified=1` (`PURGE_REQUIRE_BACKUP_VERIFIED="true"`
  default). Flag aman dimatikan lokal saat debug.
- 351/351 unit tests Worker pass; 10 tes baru: rate limit, cleanup akurat,
  access index builder + syncer, telegram dedupe.

## 2. Final architecture

```
┌──────────────┐   Firebase Auth (Google)
│  User (web)  │◀──────────────────────────┐
└──────┬───────┘                           │
       │ HTTPS                             │
       ▼                                   │
┌────────────────────┐   Bearer ID token   │
│ Cloudflare Pages   │─────────┐           │
│ (SvelteKit)        │         │           │
└───────▲────────────┘         ▼           │
        │ subscribe         ┌───────────────┐
        │ (RTDB)            │ Cloudflare    │
        │                   │ Worker (Hono) │
        │                   │  - API        │
        │                   │  - Cron       │
        │                   └──┬────────────┘
        │                      │
        │                ┌─────┴────────┬─────────────┬──────────────┐
        │                ▼              ▼             ▼              ▼
        │          ┌──────────┐  ┌────────────┐ ┌────────────┐ ┌──────────┐
        │          │   D1     │  │    R2      │ │ ImgBB /    │ │ Google   │
        │          │ source   │  │ media      │ │ ImageKit   │ │ Apps     │
        │          │ of truth │  │ staging    │ │ canonical  │ │ Script → │
        │          └──────────┘  └────────────┘ └────────────┘ │ Sheets   │
        │                                                      └──────────┘
        │
        │
        ▼
┌────────────────────┐
│ Firebase RTDB      │   Worker publisher PUT events (one-way)
│ (signaling only)   │   Client subscribes with access index gate
└────────────────────┘
```

Telegram Bot dipakai Worker untuk kirim notifikasi operasional
(backup/purge/media/realtime/cron).

## 3. Deployment decision

Opsi **Cloudflare Pages** dipilih sebagai deployment utama frontend.

Alasan:

- Frontend dan backend berada di edge runtime yang sama → routing sederhana,
  latensi rendah.
- D1 dan R2 tersedia lewat binding Worker yang sama; Pages functions (bila
  diperlukan nanti) bisa berbagi config.
- SvelteKit `adapter-auto` mendeteksi build Pages dan memilih
  `@sveltejs/adapter-cloudflare` saat di-deploy. Tidak perlu menambah
  dependency secara eksplisit.
- Firebase Hosting tetap mungkin, tapi akan memerlukan rewrite tambahan
  untuk proxy API dan dua pipeline build. Ditunda sebagai opsi cadangan.

## 4. Cloudflare Worker setup

```bash
# Dari root repo
npm install
npm run typecheck:worker
npm run build:worker    # dry-run

# Login wrangler (sekali)
wrangler login

# D1 production
wrangler d1 create new-trello-prod
#   → paste database_id ke wrangler.toml env.production (atau set per env)
wrangler d1 execute new-trello-prod --file=migrations/0001_init.sql --remote
wrangler d1 execute new-trello-prod --file=migrations/0002_media_chat_routing.sql --remote

# R2 production
wrangler r2 bucket create new-trello-media-prod
# update bucket_name di [env.production] wrangler.toml (mis.
# new-trello-media-prod) sebelum deploy.

# Secrets (set per environment dengan --env production)
wrangler secret put FIREBASE_PROJECT_ID --env production
wrangler secret put FIREBASE_DATABASE_URL --env production
wrangler secret put FIREBASE_CLIENT_EMAIL --env production
wrangler secret put FIREBASE_PRIVATE_KEY --env production
wrangler secret put IMGBB_API_KEY --env production
wrangler secret put IMAGEKIT_PUBLIC_KEY --env production
wrangler secret put IMAGEKIT_PRIVATE_KEY --env production
wrangler secret put IMAGEKIT_URL_ENDPOINT --env production
wrangler secret put GAS_BACKUP_WEBAPP_URL --env production
wrangler secret put GAS_BACKUP_SHARED_SECRET --env production
wrangler secret put TELEGRAM_BOT_TOKEN --env production
wrangler secret put TELEGRAM_CHAT_ID --env production
wrangler secret put INTERNAL_JOB_SECRET --env production
wrangler secret put REALTIME_PUBLISHER_SECRET --env production
wrangler secret put MEDIA_PROCESSOR_SECRET --env production

# Deploy
wrangler deploy --env production
```

Non-secret vars produksi (mis. `ALLOWED_ORIGINS`, `APP_ENV`) diisi via
`wrangler.toml [env.production.vars]` atau Cloudflare dashboard.

## 5. Cloudflare Pages setup

- Buat project Pages baru dan hubungkan repo GitHub (branch `main`).
- Build command: `npm run build:web`
- Build output directory: `apps/web/.svelte-kit/cloudflare` (dihasilkan
  oleh adapter-auto saat environment Cloudflare terdeteksi).
- Environment variables Pages (tab Settings → Environment variables):
  ```
  PUBLIC_FIREBASE_API_KEY
  PUBLIC_FIREBASE_AUTH_DOMAIN
  PUBLIC_FIREBASE_PROJECT_ID
  PUBLIC_FIREBASE_DATABASE_URL
  PUBLIC_API_BASE_URL                (mis. https://api.newtrello.example)
  PUBLIC_APP_NAME                    ("New Trello")
  PUBLIC_MEDIA_MAX_FILE_SIZE_BYTES   10485760
  PUBLIC_MEDIA_ALLOWED_MIME_TYPES    image/jpeg,image/png,image/webp,image/gif
  ```
- File `apps/web/_headers` diupload otomatis; memastikan header
  keamanan aktif.

## 6. D1 setup

- Satu database per environment (`new-trello-dev`, `new-trello-prod`).
- Migrasi dijalankan **manual** oleh operator, bukan saat Worker boot.
- Backup jangka panjang via cron Tahap 15 → Google Sheets.
- Untuk staging, salin migrasi dari database dev. Tidak ada migrasi schema
  baru di Tahap 16.

## 7. R2 setup

- Bucket terpisah per environment. Public access OFF.
- Object key di Worker otomatis:
  `workspaces/{ws}/boards/{bd}/cards/{cd}/attachments/{att}/{file}`.
- Proxy file via `/attachments/:id/file`; canonical URL ImgBB/ImageKit
  memicu redirect 302 saat sudah tersedia.

## 8. Firebase Auth setup

- Firebase project ada (boleh pakai existing).
- Aktifkan **Authentication → Sign-in method → Google**.
- Authorized domains meliputi domain Pages production + staging + localhost.
- Worker **hanya** memverifikasi ID token via JWKS Google; tidak perlu
  service account khusus untuk auth.

## 9. Firebase RTDB rules production

Gunakan `docs/firebase-rtdb-rules-production.json`. Cara deploy:

```bash
# Pastikan firebase-cli login
firebase login
# Jalankan dari direktori yang berisi firebase.json + rules file (boleh
# repo terpisah). Minimal: buat firebase.json sementara:
#   { "database": { "rules": "path/to/firebase-rtdb-rules-production.json" } }
firebase --project <FIREBASE_PROJECT_ID> database:update /.rules <rules.json>
# atau pakai:
firebase deploy --only database --project <FIREBASE_PROJECT_ID>
```

Setelah rules aktif:

- Client tidak bisa menulis apa pun.
- Client hanya bisa membaca event jika `/access/workspaces/{ws}/{uid} = true`
  atau `/access/boards/{bd}/{uid} = true`.

## 10. RTDB access index

Index dikelola Worker via
`apps/worker/src/realtime/realtime-access-index-service.ts`:

- `buildWorkspaceAccessIndex(db)` → daftar `(workspace_id, firebase_uid)`.
- `buildBoardAccessIndex(db)` → gabungan `board_members` aktif dan
  workspace_members `full_workspace` pada board non-`private`.
- `syncRealtimeAccessIndex(env)` → PUT per workspace/board ke
  `/access/...`.

Endpoint `POST /internal/realtime/sync-access-index` dilindungi
`X-Internal-Job-Secret`. Untuk Tahap 16 operator menjalankannya:

- Sekali setelah migrasi production selesai.
- Setelah perubahan membership besar (migrasi ulang, import CSV, dll).
- Saat membuat workspace/board production pertama kali.

Ke depan, mutation membership dapat memanggil `syncRealtimeAccessIndex`
incremental; fondasi builder sudah siap.

## 11. Google Apps Script backup setup

Lihat `docs/google-apps-script-backup-webapp.md`. Checklist production:

- Script Properties `BACKUP_SHARED_SECRET` dan `SPREADSHEET_ID` sudah diisi.
- Deploy sebagai Web App "Execute as: Me", akses "Anyone with the link".
- URL Web App di-set sebagai `wrangler secret put GAS_BACKUP_WEBAPP_URL`.
- Jalankan manual POST test memakai `INTERNAL_JOB_SECRET` + job `backup`
  sebelum cron bulan pertama.

## 12. Telegram bot setup

- Buat bot via @BotFather → dapatkan `<bot_id>:<token>`.
- Pilih chat tujuan: user, group, atau channel. Simpan `chat_id` via
  `getUpdates` atau bot `@RawDataBot`.
- Set secret:
  ```bash
  wrangler secret put TELEGRAM_BOT_TOKEN --env production
  wrangler secret put TELEGRAM_CHAT_ID --env production
  ```
- Test lewat `POST /internal/jobs/run` dengan job `all` (akan memicu realtime
  + media + backup). Notifikasi operasional muncul di chat.

## 13. Secrets checklist

Cek ulang sebelum deploy production:

- [ ] `D1 database_id` → `wrangler.toml [env.production]`.
- [ ] `R2 bucket_name` → `wrangler.toml [env.production]`.
- [ ] `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL`.
- [ ] `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (service account, 1 key).
- [ ] `IMGBB_API_KEY`, `IMGBB_UPLOAD_URL`.
- [ ] `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`.
- [ ] `GAS_BACKUP_WEBAPP_URL`, `GAS_BACKUP_SHARED_SECRET`.
- [ ] `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
- [ ] `INTERNAL_JOB_SECRET`.
- [ ] `REALTIME_PUBLISHER_SECRET`.
- [ ] `MEDIA_PROCESSOR_SECRET`.
- [ ] `MASTER_ACCOUNT_EMAILS` (CSV email Akun Master yang boleh buat workspace).
- [ ] Tidak ada secret asli di `wrangler.toml`, `.env.example`, `apps/web/**`.

## 14. Cron verification

Setelah deploy Worker production:

1. Buka Cloudflare dashboard → Workers → Cron Triggers. Verifikasi 4
   ekspresi terdaftar (`*/5 * * * *`, `0 18 1 * *`, `0 19 * * *`,
   `30 19 * * *`).
2. Tunggu 5 menit; cek tabel `cron_job_runs` (`npx wrangler d1 execute ...
   --command "SELECT job_type, status, started_at FROM cron_job_runs
   ORDER BY started_at DESC LIMIT 10"`).
3. Pastikan `realtime_publisher` dan `media_processor` berjalan tanpa
   `failed`.
4. Untuk hari ke-1 bulan berikutnya, cek `backup_runs` status `success` +
   Telegram notification backup.

## 15. Backup verification

- Worker menandai `backup_runs.backup_verified = 1` hanya bila GAS
  mengembalikan `sheets[].row_count` yang cocok dengan `tables[].row_count`
  yang dikirim.
- Purge memerlukan `backup_verified = 1` (default
  `PURGE_REQUIRE_BACKUP_VERIFIED="true"`). Jika GAS tidak mengirim
  `sheets` atau row count tidak cocok, purge di-skip → aman.
- Manual spot-check:
  1. Buka Google Sheet → verifikasi sheet `{table_name}_{target_month}`.
  2. Cocokkan jumlah baris dengan `backup_items.row_count`.
  3. Jika tidak cocok, `UPDATE backup_runs SET backup_verified=0 WHERE id=?`
     dan jalankan `runBackupRetry` pada bulan tersebut.

## 16. Purge safety

- Whitelist tabel di `purge-safety-service.ts` — hanya log lifecycle.
- `assertTableSafeToPurge` menolak tabel current-state (users,
  workspaces, boards, cards, comments, attachments, labels, invitations,
  dll).
- DELETE hanya mengenai row `retention_month <= target` dan
  `backup_status = 'backed_up'`.
- Ada hard-stop `PURGE_REQUIRE_BACKUP_VERIFIED`.

## 17. Media pipeline production

- ImgBB primary, ImageKit fallback. R2 delete menunggu canonical sukses +
  delay 24 jam (`R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS`).
- Retry 3x/hari × 7 hari. `attachment.processing_failed` mencatat failure
  final.
- Frontend tidak pernah memanggil ImgBB/ImageKit langsung.

## 18. Security headers / CSP / CORS

- Worker: `securityHeaders()` tambah `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`,
  default `Cache-Control: no-store`.
- CORS: whitelist origin spesifik via env `ALLOWED_ORIGINS`; tidak ada
  wildcard production.
- Frontend (Pages): `apps/web/_headers` mengaktifkan HSTS, X-Frame-Options,
  nosniff, permissions policy. CSP khusus belum diaktifkan default agar
  Firebase Auth popup lancar; Tahap post-16 dapat menambah `Content-Security-Policy`
  dengan domain Firebase `apis.google.com`, `*.firebaseio.com`, dll.

## 19. Rate limiting

- `apps/worker/src/http/rate-limit.ts` menyediakan soft guard per isolate.
- Diterapkan di:
  - `POST /auth/session` (20/menit per IP).
  - `/internal/jobs/*` (10/menit per IP).
  - `POST /cards/:cardId/attachments` upload (30/menit per IP).
- Untuk hard limit, set Cloudflare Rate Limiting Rule di dashboard
  (WAF). Ditulis di runbook.

## 20. Operational runbook

Lihat `docs/production-runbook.md`. Bagian utama: deploy, rollback, rotasi
secret, restore backup manual, incident response.

## 21. Disaster recovery

- Data current-state disimpan eksklusif di D1. Snapshot D1 dilakukan lewat
  `wrangler d1 export new-trello-prod --remote > backup.sql` (manual,
  mingguan direkomendasikan).
- Lifecycle logs (activity_logs, realtime_outbox, notifications,
  telegram_notification_logs) diarsipkan ke Google Sheets tiap bulan.
- Saat recovery:
  1. Buat D1 baru via `wrangler d1 create`.
  2. Apply `0001_init.sql` + `0002_media_chat_routing.sql`.
  3. Import snapshot terakhir (`wrangler d1 execute --file=backup.sql`).
  4. Jalankan `POST /internal/realtime/sync-access-index` dengan secret.
  5. Jalankan `POST /internal/jobs/run` untuk memastikan cron siap.

## 22. Known limitations

Lihat bab 23 di bawah + `docs/release-notes-v1.0.0.md`.

- Verifikasi backup mengandalkan GAS mengembalikan `sheets[].row_count`.
  Jika GAS diubah dan tidak memberi detail per sheet, purge aman
  di-skip tapi perlu perbaikan template GAS.
- Access index RTDB disinkronisasi manual via endpoint internal; tidak ada
  auto-trigger saat mutation membership. Dampak: perubahan keanggotaan
  tidak langsung tercermin di RTDB hingga sync dijalankan.
- Rate limit in-memory per isolate; di bawah beban besar kurang deterministik.
  Tambahkan Cloudflare Rate Limiting Rule di dashboard jika diperlukan.
- `wrangler dev` tidak menjalankan cron otomatis. Verifikasi lewat
  `/internal/jobs/run`.

## 23. Release v1.0.0 checklist

- [x] Typecheck web + worker bersih.
- [x] Test worker 351/351 pass.
- [x] Build web dan worker (`wrangler deploy --dry-run`) sukses.
- [x] Secret scan bersih.
- [x] `.env.example` berisi placeholder saja.
- [x] RTDB rules produksi siap (`docs/firebase-rtdb-rules-production.json`).
- [x] `_headers` frontend siap (`apps/web/_headers`).
- [x] Runbook tersedia (`docs/production-runbook.md`).
- [x] Release notes tersedia (`docs/release-notes-v1.0.0.md`).
- [ ] Deploy D1 production + migrate (operator).
- [ ] Deploy R2 production (operator).
- [ ] Set seluruh secret production (operator).
- [ ] Deploy Worker production (`wrangler deploy --env production`).
- [ ] Deploy Cloudflare Pages (connect repo).
- [ ] Verifikasi cron + backup + media + realtime + Telegram.
- [ ] Tag `v1.0.0` setelah semua verifikasi hijau.
