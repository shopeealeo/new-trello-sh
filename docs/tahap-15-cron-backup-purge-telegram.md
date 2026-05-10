# Tahap 15 — Cron Jobs, Backup Google Sheets, Purge Data, Media Retry, Realtime Publisher, dan Telegram Operational Notifications

> Status: ✅ Selesai.
>
> Tahap ini menghubungkan seluruh pipeline Tahap 12 (realtime outbox),
> Tahap 14 (media R2 + ImgBB + ImageKit), dan lifecycle backup/purge
> Tahap 4 menjadi jadwal cron otomatis di Cloudflare Workers. Tidak ada
> migrasi schema baru; semua tabel (`cron_job_runs`, `backup_runs`,
> `backup_run_attempts`, `backup_items`, `purge_runs`, `purge_run_attempts`,
> `telegram_notification_logs`) sudah tersedia sejak Tahap 4.

---

## 1. Ringkasan Tahap 15

- Worker memiliki `scheduled(event, env, ctx)` yang memanggil
  `handleScheduled` dari `apps/worker/src/cron/cron-dispatcher.ts`. Setiap
  ekspresi cron dipetakan ke job yang relevan.
- Job otomatis:
  - **Realtime publisher cron** (5 menit) — `publishPendingRealtimeOutbox`.
  - **Media processor cron** (5 menit) — `runMediaProcessor`.
  - **Monthly backup kickoff** (tanggal 1 jam 18 UTC / 01.00 WIB).
  - **Daily backup retry + purge retry** (19 UTC / 02.00 WIB).
  - **Purge after backup + cleanup finished jobs** (19:30 UTC / 02.30 WIB).
- Tabel `cron_job_runs` mencatat siklus setiap job (running → success /
  failed / skipped, lengkap dengan durasi dan metadata).
- Telegram operational notifications dikirim untuk event kritis: backup
  sukses/gagal/gagal final, purge sukses/gagal/blocked, ringkasan media
  gagal final, summary realtime error, cron failure.
- Endpoint manual `POST /internal/jobs/run` tersedia dengan header
  `X-Internal-Job-Secret` untuk menjalankan job tanpa menunggu cron.

## 2. Cron schedule (UTC)

| Ekspresi | Jam WIB | Job | Env flag |
| --- | --- | --- | --- |
| `*/5 * * * *` | tiap 5 menit | realtime publisher + media processor | `CRON_REALTIME_PUBLISHER_ENABLED`, `CRON_MEDIA_PROCESSOR_ENABLED` |
| `0 18 1 * *` | 01.00 WIB tgl 1 | monthly backup kickoff | `CRON_BACKUP_ENABLED` |
| `0 19 * * *` | 02.00 WIB harian | daily backup retry + purge retry | `CRON_BACKUP_ENABLED`, `CRON_PURGE_ENABLED` |
| `30 19 * * *` | 02.30 WIB harian | purge after backup + cleanup | `CRON_PURGE_ENABLED` |

Master switch `CRON_ENABLED="true"` harus aktif. Tiap flag spesifik dapat
dinonaktifkan tanpa mengubah jadwal.

## 3. Cron dispatcher

Alur `handleScheduled`:

1. Baca master flag `CRON_ENABLED`. Jika `false`, keluar dengan summary
   kosong.
2. Cocokkan `event.cron` dengan peta ekspresi.
3. Untuk tiap job yang dipicu:
   - `recordCronStart` → baris `cron_job_runs` status `running`.
   - Jalankan fungsi job dalam try/catch.
   - Saat sukses: `recordCronFinish(status='success')`.
   - Saat gagal: `recordCronFinish(status='failed', errorMessage)` + kirim
     Telegram `cron.failure` (best-effort).
4. Setiap job mengembalikan ringkasan sendiri; kegagalan satu job tidak
   membatalkan lainnya.

Enum `cron_job_runs.job_type` dipetakan via `CRON_JOB_DB_MAPPING` (misal
`realtime_publisher` → `outbox_retry`) agar lolos CHECK constraint Tahap 4.

## 4. Media processor cron

- Memanggil `runMediaProcessor({ env, db, bucket, maxJobs: 20 })` dari Tahap
  14.
- Menghitung `failed_final`; jika lebih dari 0 mengirim Telegram
  `media.failed_summary`.
- Retry 3x/hari × 7 hari dihandle di dalam `media_delivery_jobs`; dispatcher
  hanya memicu eksekusi.
- Job `delete_r2_after_success` otomatis dijadwalkan oleh pipeline Tahap 14
  setelah canonical sukses; cron ini hanya mengeksekusinya saat waktu
  terpenuhi.

## 5. Realtime publisher cron

- Memanggil `publishPendingRealtimeOutbox(env)` setiap 5 menit.
- Menghormati `REALTIME_PUBLISHER_ENABLED`, `REALTIME_PUBLISH_BATCH_SIZE`,
  `REALTIME_MAX_ATTEMPTS`.
- Mengirim Telegram `realtime.error_summary` saat `failed > 0` atau
  `skipped > 0`.
- Tidak ada perubahan envelope dan tidak ada refetch ping; D1 tetap source
  of truth.

## 6. Backup architecture D1 → GAS → Google Sheets

```
Cron 01.00 WIB
  └─ runMonthlyBackupKickoff(env)
       ├─ createOrGetBackupRun(target_month = T-RETENTION_MONTHS)
       ├─ recordBackupAttemptStart
       ├─ buildBackupPayload (activity_logs + realtime_outbox + notifications
       │                       + telegram_notification_logs)
       │    - SELECT … WHERE retention_month <= ? AND backup_status = 'not_yet'
       ├─ sendBackupToGas (POST JSON + X-Backup-Secret header)
       ├─ sukses:
       │    - markAttemptSuccess
       │    - buildBackupItemStatements (exported)
       │    - markBackupSuccess (spreadsheet_id, spreadsheet_url)
       │    - UPDATE backup_status='backed_up' di row sumber
       │    - Telegram backup.success
       └─ gagal:
            - markAttemptFailure + markBackupFailure
            - Telegram backup.failed_attempt / backup.failed_final
```

Worker tidak pernah menyimpan URL GAS mentah di DB; yang disimpan adalah
`gas_webapp_url_hash` (`sha256:...`) untuk audit.

## 7. Google Apps Script Web App setup

Lihat `docs/google-apps-script-backup-webapp.md` untuk langkah lengkap.
Ringkas:

1. Buat Spreadsheet.
2. Extensions → Apps Script, paste `scripts/google-apps-script/backup-webapp.gs`.
3. Script Properties: `BACKUP_SHARED_SECRET`, `SPREADSHEET_ID`.
4. Deploy → Web app (Execute as: Me; Who has access: Anyone with the link).
5. Salin URL ke `wrangler secret put GAS_BACKUP_WEBAPP_URL`.

## 8. Backup retry policy

- Env: `BACKUP_MAX_ATTEMPTS_PER_DAY="3"`, `BACKUP_MAX_RETRY_DAYS="5"`.
- `attempts_today` naik setiap kali `recordBackupAttemptStart` dipanggil.
  Ketika ≥ `max_attempts_per_day`, status `failed_for_day`, `day_index`
  naik 1, `attempts_today` di-reset.
- Jika `day_index > max_retry_days`, status `failed_final` dan purge untuk
  target_month tersebut diblokir.
- Cron daily (02.00 WIB) memanggil `runBackupRetry(env)` yang otomatis
  melanjutkan run aktif / membuat baru bila belum ada.

## 9. Purge policy

- Env: `PURGE_MAX_ATTEMPTS_PER_DAY="3"`, `PURGE_MAX_RETRY_DAYS="5"`.
- `runPurgeAfterBackup` mencari `backup_runs.status = 'success'` untuk
  target_month. Jika tidak ada, purge di-skip (`status = 'skipped'`) atau
  ditandai `blocked_by_backup_failure` bila baris sudah ada.
- DELETE hanya menyasar row dengan `retention_month <= target_month` dan
  `backup_status = 'backed_up'`. Artinya:
  - activity_logs lama yang sudah diekspor.
  - realtime_outbox published/skipped yang sudah diekspor.
  - notifications yang sudah diekspor.
  - telegram_notification_logs yang sudah diekspor.

## 10. Purge safety rules

Whitelist tabel ada di `purge-safety-service.ts`. Tabel current-state aktif
(`users`, `workspaces`, `workspace_members`, `boards`, `board_members`,
`lists`, `cards`, `attachments`, `comments`, `labels`, `invitations`, …)
**tidak pernah** masuk daftar ini. `assertTableSafeToPurge` melempar error
bila ada caller yang mencoba memurge tabel tersebut.

Query DELETE memakai prepared statement dengan parameter `target_month`;
tidak ada interpolasi string.

## 11. Telegram operational notifications

`sendOperationalNotification(env, input)` menulis baris ke
`telegram_notification_logs` lebih dulu lalu memanggil
`sendTelegramMessage`. Hasil (sent/failed/skipped) diupdate balik ke baris
log. Token bot hanya dibaca dari `TELEGRAM_BOT_TOKEN` env; chat id default
dari `TELEGRAM_CHAT_ID` / `TELEGRAM_DEFAULT_CHAT_ID`.

Template pesan (Bahasa Indonesia) di
`apps/worker/src/notifications/notification-message-templates.ts`:

- `backupStartedMessage` → 🟦 Pencadangan dimulai…
- `backupSuccessMessage` → ✅ Pencadangan berhasil… `Total {n} baris. Purge dapat dijalankan.`
- `backupFailedAttemptMessage` → ⚠️ Gagal pada hari ke-N…
- `backupFailedFinalMessage` → ❌ Gagal final… `Purge dibatalkan.`
- `purgeStartedMessage` / `purgeSuccessMessage` / `purgeFailedMessage` /
  `purgeBlockedMessage`.
- `mediaFailedSummaryMessage` → ⚠️ Pemroses media: N lampiran gagal final…
- `realtimeErrorSummaryMessage` → ⚠️ Publisher realtime…
- `cronFailureMessage` → ⚠️ Cron bermasalah…

Kegagalan kirim Telegram **tidak** membatalkan job utama.

## 12. Internal manual jobs route

`POST /internal/jobs/run`:

- Header: `X-Internal-Job-Secret: <INTERNAL_JOB_SECRET>`.
- Body:
  ```json
  { "job": "realtime|media|backup|backup_retry|purge|cleanup|all",
    "target_month": "YYYY-MM" }
  ```
- Tujuan: memicu job dari mesin admin tanpa menunggu cron (misal untuk
  debug di staging). Tidak pernah di-expose ke frontend.

Endpoint manual Tahap 12 (`/internal/realtime/publish`) dan Tahap 14
(`/internal/media/process`) tetap tersedia.

## 13. R2 bucket setup

Worker Tahap 14 sudah mendeklarasikan binding `MEDIA_BUCKET` di
`wrangler.toml` dengan nama dev `new-trello-media-dev`. Tahap 15 tidak
membuat bucket otomatis; operator wajib menjalankan perintah berikut:

```bash
# Dev
wrangler r2 bucket create new-trello-media-dev

# Staging (contoh — sesuaikan nama)
wrangler r2 bucket create new-trello-media-staging --env staging

# Production (contoh — sesuaikan nama)
wrangler r2 bucket create new-trello-media-production --env production
```

Ubah nama `bucket_name` di `[env.staging]` / `[env.production]` pada
`wrangler.toml` bila ingin memakai nama berbeda per environment. Jangan
menempelkan credential Cloudflare ke repo.

## 14. Env variables

Placeholder baru di `.env.example`:

```
CRON_ENABLED="true"
CRON_REALTIME_PUBLISHER_ENABLED="true"
CRON_MEDIA_PROCESSOR_ENABLED="true"
CRON_BACKUP_ENABLED="true"
CRON_PURGE_ENABLED="true"
CRON_TELEGRAM_NOTIFICATIONS_ENABLED="true"
INTERNAL_JOB_SECRET="REPLACE_ME"
```

Env lifecycle yang dipakai (sebagian sudah ada sejak Tahap 4):

```
GAS_BACKUP_WEBAPP_URL="REPLACE_ME"
GAS_BACKUP_SHARED_SECRET="REPLACE_ME"
DATA_RETENTION_MODE="safe_current_state"
RETENTION_MONTHS="3"
BACKUP_MAX_ATTEMPTS_PER_DAY="3"
BACKUP_MAX_RETRY_DAYS="5"
PURGE_MAX_ATTEMPTS_PER_DAY="3"
PURGE_MAX_RETRY_DAYS="5"
TELEGRAM_BOT_TOKEN="REPLACE_ME"
TELEGRAM_CHAT_ID="REPLACE_ME"
TELEGRAM_NOTIFICATIONS_ENABLED="true"
REALTIME_PUBLISH_BATCH_SIZE="50"
REALTIME_MAX_ATTEMPTS="5"
MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY="3"
MEDIA_UPLOAD_MAX_RETRY_DAYS="7"
```

## 15. How to run locally / manual

- Local dev: `npm run dev:worker`. Cron tidak dieksekusi otomatis oleh
  Wrangler dev tanpa flag khusus; pakai endpoint `POST /internal/jobs/run`
  dengan `X-Internal-Job-Secret` untuk memicu.
- Trigger manual di production:
  ```bash
  curl -X POST https://worker-host/internal/jobs/run \
    -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \
    -H "Content-Type: application/json" \
    -d '{"job":"backup","target_month":"2026-02"}'
  ```
- Verifikasi status di `cron_job_runs`, `backup_runs`, `purge_runs`,
  `telegram_notification_logs`.

## 16. Data yang tidak boleh dipurge

`CURRENT_STATE_TABLES_DO_NOT_AGE_PURGE` (shared) — users, master_accounts,
workspaces, workspace_members, boards, board_members, lists, cards,
attachments, comments, labels, invitations, dll. `purge-safety-service.ts`
menolak nama tabel ini. Untuk menghapus data tersebut secara permanen,
diperlukan workflow destructive terpisah (bukan lifecycle cron).

## 17. Data eligible for purge

- `activity_logs` — row `retention_month <= target` dan `backup_status = 'backed_up'`.
- `realtime_outbox` — status `published`/`skipped`, kriteria sama.
- `notifications` — kriteria sama.
- `telegram_notification_logs` — kriteria sama.

Tabel lain (media delivery jobs, backup/purge attempts, cron_job_runs)
dibersihkan lewat `runCleanupFinishedJobs` dengan cut-off 7 hari.

## 18. Tests

Total **341 worker tests pass** (38 baru di Tahap 15):

- `apps/worker/src/cron/__tests__/cron-dispatcher.test.ts` (7 kasus) —
  pemetaan cron → job + env flag toggle.
- `apps/worker/src/backup/__tests__/backup-month-service.test.ts` (4) —
  target month math dan default retention.
- `apps/worker/src/backup/__tests__/backup-payload-service.test.ts` (3) —
  struktur payload + checksum + secret tidak masuk checksum.
- `apps/worker/src/backup/__tests__/backup-gas-client.test.ts` (4) —
  guard env, header secret, error response, hash URL.
- `apps/worker/src/purge/__tests__/purge-safety-service.test.ts` (5) —
  whitelist + proteksi current-state.
- `apps/worker/src/notifications/__tests__/notification-message-templates.test.ts`
  (9) — pesan Bahasa Indonesia.
- `apps/worker/src/notifications/__tests__/telegram-service.test.ts` (5) —
  header, guard env/token, tidak expose token di response.
- `apps/worker/src/routes/__tests__/internal-jobs-route-static.test.ts`
  (1) — registrasi rute.

## 19. Batasan Tahap 15

- Belum ada UI dashboard monitoring; status cron dibaca via D1 query manual.
- RTDB rules production hardening ditunda ke Tahap 16.
- Tidak mengeksekusi Telegram photo routing user-facing — hanya operational.
- Tidak mengubah source of truth: D1 tetap utama; Google Sheets hanya
  arsip.
- Wrangler dev tidak menjalankan cron otomatis; uji lewat endpoint internal.
- Deploy final Cloudflare Pages / Firebase Hosting belum dilakukan.
- Tidak ada cron membuat R2 bucket otomatis; operator menjalankannya manual.

## 20. Kesiapan Tahap 16

Tahap 16 tinggal menyelesaikan:

- Keputusan final hosting frontend (Cloudflare Pages vs Firebase Hosting).
- Hardening RTDB rules (membership index, per-user read).
- Konfigurasi production D1, R2, Firebase project, ImgBB/ImageKit key,
  Telegram bot, GAS Web App.
- CSP header produksi, rate limit, audit keamanan.
- Runbook operasi (rotasi secret, disaster recovery, backup verification).
- CI/CD (opsional).
- Tag `v1.0.0` dan release notes.
