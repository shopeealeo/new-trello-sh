# Runbook Operasi — New Trello

Panduan praktis untuk operator setelah Tahap 16. Semua perintah dijalankan
dari root repo kecuali dinyatakan lain.

> Untuk go-live pertama, ikuti urutan di
> [`docs/tahap-16-1-go-live-setup.md`](./tahap-16-1-go-live-setup.md)
> terlebih dahulu. Dokumen ini fokus pada operasi harian setelah launch.

## Helper go-live (aman, tanpa secret)

```bash
npm run go-live:check     # nama env mana yang belum diisi di shell lokal
npm run go-live:commands  # template wrangler secret put (tidak meminta nilai)
WORKER_URL=https://... npm run go-live:smoke  # urutan smoke test prod
```

## Quick start lokal

```bash
npm install
npm run typecheck:worker
npm run build:worker     # dry-run
npm run dev:worker       # wrangler dev di http://localhost:8787
npm run dev:web          # SvelteKit dev di http://localhost:5173
```

Catatan: `wrangler dev` tidak menjalankan cron. Pakai endpoint internal
(lihat "Trigger job manual").

## Deploy Worker (backend)

1. Login sekali: `wrangler login`.
2. Pastikan `wrangler.toml` env production punya `database_id` + `bucket_name`
   yang benar.
3. Set seluruh secret (lihat `docs/tahap-16-production-readiness.md` bab 13).
4. Jalankan:
   ```bash
   npm run typecheck:worker
   npm run test:worker
   wrangler deploy --dry-run --env production
   wrangler deploy --env production
   ```

## Migrasi D1

```bash
# Dev
wrangler d1 execute new-trello --local --file=migrations/0001_init.sql
wrangler d1 execute new-trello --local --file=migrations/0002_media_chat_routing.sql

# Production (satu kali saat setup)
wrangler d1 execute new-trello-prod --remote --file=migrations/0001_init.sql
wrangler d1 execute new-trello-prod --remote --file=migrations/0002_media_chat_routing.sql
```

## Membuat R2 bucket

```bash
wrangler r2 bucket create new-trello-media-dev
wrangler r2 bucket create new-trello-media-prod
```

Lalu perbarui `bucket_name` di `wrangler.toml` per environment.

## Deploy frontend (Cloudflare Pages)

Via dashboard:

1. Create project → Connect GitHub → pilih repo `new-trello`, branch `main`.
2. Build command: `npm run build:web`.
3. Build output directory: `apps/web/.svelte-kit/cloudflare`.
4. Set environment variables Pages (lihat bab 5 di produksi readiness).

Setelah deploy, file `apps/web/_headers` otomatis disertakan oleh
`@sveltejs/adapter-cloudflare` ke dalam output `.svelte-kit/cloudflare/`.

## Set / rotasi secret Worker

```bash
wrangler secret put <NAMA> --env production
# Ketik nilai baru, enter.
```

Untuk rotasi (mis. Telegram bot token):

1. Buat token baru di @BotFather.
2. `wrangler secret put TELEGRAM_BOT_TOKEN --env production`.
3. Cabut token lama via BotFather.
4. Trigger `POST /internal/jobs/run` job `all` untuk memverifikasi.

Rotasi `GAS_BACKUP_SHARED_SECRET`:

1. Ganti `BACKUP_SHARED_SECRET` di Google Apps Script Script Properties.
2. `wrangler secret put GAS_BACKUP_SHARED_SECRET --env production`.
3. Jalankan `POST /internal/jobs/run` job `backup_retry`.

## Trigger job manual

```bash
curl -X POST https://<worker-host>/internal/jobs/run \
  -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"job":"realtime"}'
```

Nilai `job`: `realtime`, `media`, `backup`, `backup_retry`, `purge`,
`cleanup`, `all`.

Sinkronisasi RTDB access index:

```bash
curl -X POST https://<worker-host>/internal/realtime/sync-access-index \
  -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## Verifikasi setelah deploy

Gunakan query D1 cepat (`wrangler d1 execute new-trello-prod --remote
--command "..."`):

- Cron: `SELECT job_type, status, started_at FROM cron_job_runs ORDER BY started_at DESC LIMIT 20;`
- Backup: `SELECT target_month, status, backup_verified, rows_exported FROM backup_runs ORDER BY created_at DESC LIMIT 6;`
- Purge: `SELECT target_month, status, rows_deleted FROM purge_runs ORDER BY created_at DESC LIMIT 6;`
- Media: `SELECT job_type, status, COUNT(*) FROM media_delivery_jobs GROUP BY job_type, status;`
- Telegram: `SELECT message_type, status, COUNT(*) FROM telegram_notification_logs GROUP BY message_type, status;`

## Verifikasi cron

1. Cloudflare dashboard → Worker → Cron Triggers: pastikan 4 ekspresi
   tercentang.
2. Tunggu 5-10 menit, cek `cron_job_runs` berisi row baru dengan status
   `success`.
3. Cek chat Telegram: notifikasi untuk realtime/media bila ada masalah.

## Verifikasi backup

1. Jalankan `POST /internal/jobs/run` job `backup` manual.
2. Cek baris baru `backup_runs` status `success`, `backup_verified = 1`.
3. Buka Google Sheet → verifikasi sheet bernama `<table>_<YYYY-MM>` terisi.
4. Cocokkan `backup_items.row_count` dengan jumlah baris di sheet.

## Verifikasi media upload

1. Login aplikasi sebagai user dengan permission `card.upload_attachment`.
2. Buka kartu, unggah gambar kecil.
3. Cek tabel `attachments`: baris baru `canonical_provider='r2'`,
   `upload_status='available_r2'`.
4. Jalankan `POST /internal/jobs/run` job `media`.
5. Refresh: `canonical_provider='imgbb'`, `upload_status='available_imgbb'`,
   job `delete_r2_after_success` dijadwalkan.

## Verifikasi realtime

1. Buka dua browser berbeda, login dua user pada board yang sama.
2. Buat kartu di tab A → tab B menampilkan kartu dalam <5 detik.
3. Bila tidak muncul, sinkronkan index: `POST /internal/realtime/sync-access-index`.
4. Cek `realtime_outbox` berstatus `published`.

## Rollback Worker

- `wrangler rollback --env production` (melihat daftar versi yang bisa
  dipulihkan).
- Atau re-deploy dari commit git sebelumnya:
  ```bash
  git checkout <commit-hash>
  wrangler deploy --env production
  git checkout main
  ```

## Rollback frontend

Cloudflare Pages dashboard → Deployments → pilih versi sukses terakhir →
"Rollback to this deployment".

## Restore backup Google Sheets → D1 manual

Backup hanya berisi lifecycle logs (activity_logs, realtime_outbox,
notifications, telegram_notification_logs). Untuk mengembalikannya ke D1:

1. Ekspor sheet target sebagai CSV.
2. Konversi CSV → SQL INSERT menggunakan skrip ad-hoc (`scripts/` bisa
   ditambah bila dibutuhkan rutin).
3. Jalankan `wrangler d1 execute new-trello-prod --remote --file=restored.sql`.
4. Periksa `backup_status` kembali ke `backed_up` (jangan gandakan data).

Data current-state tidak ada di Google Sheets; restore memakai snapshot
`wrangler d1 export` yang diambil terjadwal.

## Snapshot D1 (rekomendasi mingguan)

```bash
wrangler d1 export new-trello-prod --remote --output=backup-$(date +%Y%m%d).sql
```

Simpan di storage internal organisasi. Tidak dicommit ke repo.

## Incident checklist

1. Identifikasi alert Telegram (backup/purge/media/realtime/cron).
2. Buka Cloudflare dashboard → Workers → Logs (tail realtime).
3. Jalankan query D1 diagnostik di atas.
4. Jika cron macet total: non-aktifkan flag yang bermasalah
   (mis. `CRON_MEDIA_PROCESSOR_ENABLED="false"`) via `wrangler secret put`
   + redeploy, lalu lanjutkan debug.
5. Jika GAS bermasalah: `PURGE_REQUIRE_BACKUP_VERIFIED="false"` tetap
   BUKAN opsi produksi — solusinya perbaiki GAS.
6. Setelah insiden selesai, tulis post-mortem singkat + arsipkan di folder
   `docs/incidents/` (opsional).

## Troubleshooting umum

| Gejala | Kemungkinan | Tindakan |
| --- | --- | --- |
| 401 di `/auth/session` | Token Firebase kedaluwarsa | Login ulang; cek clock skew |
| 403 `NOT_INVITED` | User belum diundang | Undang via UI workspace/board |
| 429 "Terlalu banyak permintaan" | Rate limit lokal tersentuh | Tunggu lalu retry |
| Backup `failed_for_day` berulang | GAS quota / URL salah | Rotasi GAS URL + secret |
| Telegram skipped `deduped` | Pesan identik dalam 10 menit | Bukan error; jika perlu info baru, tunggu window |
| Client tidak menerima event realtime | Access index belum sync | Jalankan sync-access-index |
| Media tetap "Sementara" | Cron media belum jalan | Trigger manual media job |
