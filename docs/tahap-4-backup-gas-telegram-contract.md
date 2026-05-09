# Spec Tahap 4 — Backup (Google Apps Script) & Telegram Notification Contract

> Dokumen ini menetapkan kontrak antara Cloudflare Worker, Google Apps Script Web App, dan Telegram Bot untuk backup bulanan + purge + notifikasi. Kode produksi (GAS `doPost`, Telegram sender, cron handler) dibangun di Tahap 15; Tahap 4 hanya schema + kontrak + template pesan.
>
> **Catatan penting:** Telegram notification yang dibahas di sini adalah **system notification** untuk operasional backup/purge (dikirim ke `TELEGRAM_CHAT_ID` global). Ini berbeda dari **media routing Telegram** yang dibahas di [`docs/tahap-4-1-media-chat-routing-design.md`](./tahap-4-1-media-chat-routing-design.md), yang mengirim foto kartu (`sendPhoto`) ke target per-label (user/group/channel) via `telegram_targets` + `label_routes`. Keduanya memakai bot token yang sama (`TELEGRAM_BOT_TOKEN`) tapi target dan pipeline berbeda.

---

## 1. Arsitektur Backup

```
┌────────────────────┐   1. monthly cron       ┌──────────────────────┐
│  Cloudflare Worker │ ──────────────────────▶ │  D1 (source of truth)│
│  (Cron Trigger)    │ ◀────────────────────── │  read eligible rows  │
└─────────┬──────────┘   2. build JSON payload └──────────────────────┘
          │
          │ 3. POST JSON { secret, backup_run_id, target_month, tables, metadata }
          ▼
┌────────────────────┐   4. write to sheets    ┌──────────────────────┐
│  Google Apps Script│ ──────────────────────▶ │  Google Sheets (per  │
│  Web App (doPost)  │                         │  workspace/table)    │
└─────────┬──────────┘                         └──────────────────────┘
          │ 5. respond { ok, spreadsheet_id, spreadsheet_url, sheets[] }
          ▼
┌────────────────────┐   6. write backup_runs / attempts / items
│  Cloudflare Worker │ ──────────────────────▶ D1
│                    │
│                    │   7. send Telegram (via TELEGRAM_BOT_TOKEN)
│                    │ ──────────────────────▶ Telegram Bot API
│                    │
│                    │   8. if success, trigger purge job next cron
└────────────────────┘
```

**Prinsip:**

- Worker tidak perlu Google service account penuh. Otorisasi cukup lewat **shared secret** ke GAS Web App.
- GAS Web App dideploy sebagai *"Execute as: Me"* (pemilik Google account), *"Who has access: Anyone with the link"*. Privacy dipertahankan lewat shared secret, **bukan** lewat URL obscurity.
- Worker menyimpan `SHA-256(GAS_BACKUP_WEBAPP_URL)` di `backup_runs.gas_webapp_url_hash` untuk audit tanpa membocorkan URL.
- Bot token Telegram dan shared secret GAS disimpan di **Worker Secret** (`wrangler secret put ...`), **tidak** di `wrangler.toml` dan **tidak** di D1.

---

## 2. Payload: Worker → GAS

`Content-Type: application/json`

```json
{
  "secret": "<GAS_BACKUP_SHARED_SECRET>",
  "backup_run_id": "uuid-v4",
  "target_month": "2026-02",
  "workspace_id": null,
  "tables": [
    {
      "table_name": "activity_logs",
      "columns": [
        "id", "workspace_id", "board_id", "entity_type", "entity_id",
        "actor_id", "action_type", "category", "summary",
        "before_json", "after_json", "metadata_json",
        "visibility_scope", "deep_link_uri", "created_at", "retention_month"
      ],
      "rows": [
        {
          "id": "...",
          "workspace_id": "...",
          "board_id": "...",
          "entity_type": "card",
          "entity_id": "...",
          "actor_id": "...",
          "action_type": "card.moved",
          "category": "movement",
          "summary": "Andi memindahkan kartu …",
          "before_json": "...",
          "after_json": "...",
          "metadata_json": null,
          "visibility_scope": "workspace_members",
          "deep_link_uri": "/w/.../b/...?focus=card:...",
          "created_at": 1706745600000,
          "retention_month": "2026-02"
        }
      ]
    },
    {
      "table_name": "realtime_outbox",
      "columns": ["..."],
      "rows": [ { "...": "..." } ]
    }
  ],
  "metadata": {
    "generated_at": 1715251200000,
    "row_count": 12430,
    "checksum": "sha256:2c9e..."
  }
}
```

**Catatan payload:**

- `workspace_id` bisa `null` untuk backup multi-workspace global, atau berisi id tertentu kalau backup dipecah per workspace.
- `tables[].columns` selalu eksplisit — memudahkan GAS menulis header.
- `tables[].rows` array object dengan key sama persis dengan `columns`. (Key–value object lebih forgiving saat kolom bertambah di migration selanjutnya.)
- `metadata.checksum` = `sha256:` + hex SHA-256 dari `JSON.stringify({ tables })` (worker-side compute). GAS boleh verifikasi, tapi tidak wajib.
- Ukuran payload harus dipecah ke beberapa panggilan bila > 5 MB. Worker bertanggung jawab chunking; GAS memproses satu payload per request.

---

## 3. Response: GAS → Worker

### 3.1 Success

```json
{
  "ok": true,
  "spreadsheet_id": "1AbCdEfGhIjKlMn...",
  "spreadsheet_url": "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMn.../edit",
  "sheets": [
    { "table_name": "activity_logs", "row_count": 12430 },
    { "table_name": "realtime_outbox", "row_count": 812 }
  ]
}
```

### 3.2 Failure

```json
{
  "ok": false,
  "error": "GAS_QUOTA_EXCEEDED",
  "message": "Batas kuota eksekusi harian tercapai."
}
```

Kode error yang direncanakan:

| `error` | Arti | Tindakan Worker |
| --- | --- | --- |
| `INVALID_SECRET` | Secret tidak cocok | Stop retry, kirim Telegram critical. Investigasi manual. |
| `PAYLOAD_TOO_LARGE` | Payload > batas GAS (6 MB) | Worker harus chunking, retry dengan payload lebih kecil. |
| `PAYLOAD_MALFORMED` | JSON tidak sesuai contract | Stop retry, log ke `backup_run_attempts.error_message`, fix di worker. |
| `GAS_QUOTA_EXCEEDED` | Google Apps Script quota | Retry besok (day_index+1). |
| `SHEETS_WRITE_FAILED` | Gagal tulis ke Sheets | Retry attempt berikutnya. |
| `UNKNOWN` | Error lain | Retry attempt berikutnya, cek log. |

Worker menyimpan `response_json` mentah ke `backup_run_attempts.response_json` untuk audit.

---

## 4. GAS Security

- **Shared secret wajib.** `doPost(e)` cek `JSON.parse(e.postData.contents).secret === SCRIPT_PROPERTY_SHARED_SECRET`.
- **Jangan tampilkan URL Web App di repository publik.** Simpan hanya di Worker Secret.
- **Validasi payload**: `target_month` harus `/^\d{4}-(0[1-9]|1[0-2])$/`, `backup_run_id` UUID, `tables` array non-kosong.
- **Limit ukuran** payload per request (misal 5 MB). Jika over, response `PAYLOAD_TOO_LARGE`.
- **Chunking** diurus Worker: kalau satu bulan > 5 MB, Worker split per tabel atau per batch row.
- **Sheets access**: spreadsheet target harus dimiliki oleh akun yang sama dengan pemilik GAS. Share ke operator tambahan dengan view-only.
- **Logging GAS**: jangan log payload penuh (bisa berisi summary komentar). Cukup `target_month`, `backup_run_id`, status.

---

## 5. Telegram Message Templates (Bahasa Indonesia)

Semua pesan pakai Bahasa Indonesia dan mengikuti ID di `TELEGRAM_MESSAGE_TYPES` (`packages/shared/src/types/notification.ts`).

### Backup

- `backup.started`
  > 🟡 **Backup dimulai**
  > Target bulan: **{target_month}**
  > ID: `{backup_run_id}`
  > Percobaan ke: {attempt_number} (hari ke-{day_index})
- `backup.success`
  > ✅ **Backup berhasil**: data **{target_month}** sudah dikirim ke Google Sheets.
  > Total: **{row_count}** baris ({bytes_human}).
  > Spreadsheet: {spreadsheet_url}
  > Purge akan dijalankan berikutnya.
- `backup.failed_attempt_1`
  > ⚠️ **Backup gagal (percobaan 1/3)**
  > Target: **{target_month}**
  > Alasan: {error_message}
  > Akan dicoba ulang otomatis.
- `backup.failed_attempt_2` / `backup.failed_attempt_3` — sama template, nomor berbeda.
- `backup.failed_for_day`
  > 🔁 **Backup gagal hari ini (hari ke-{day_index}/5)**
  > Target: **{target_month}**
  > Akan dicoba lagi besok.
- `backup.failed_final`
  > ❌ **Backup gagal final**: data **{target_month}** gagal dibackup setelah 5 hari percobaan.
  > Purge dibatalkan. Perlu pengecekan manual.
  > ID: `{backup_run_id}`

### Purge

- `purge.started`
  > 🟡 **Purge dimulai**
  > Target bulan: **{target_month}**
  > Backup terkait: `{backup_run_id}`
- `purge.success`
  > 🧹 **Purge berhasil**: data historis **{target_month}** yang sudah dibackup berhasil dihapus dari D1.
  > Total baris dihapus: **{rows_deleted}**.
- `purge.failed`
  > ⚠️ **Purge gagal**
  > Target: **{target_month}**
  > Alasan: {error_message}
  > Akan dicoba ulang otomatis.
- `purge.blocked_by_backup_failure`
  > 🚫 **Purge diblokir**: backup **{target_month}** belum sukses. Purge tidak dijalankan.

### Sistem

- `retention.summary_monthly`
  > 📊 **Ringkasan retensi {month}**
  > Baris aktif di D1: ≈ {active_rows}
  > Sudah dibackup: {backed_up_rows}
  > Menunggu backup: {pending_rows}
- `cron.error`
  > ⚠️ **Cron error**: {job_type} gagal pada {timestamp}.
  > Pesan: {error_message}
- `gas.error`
  > ⚠️ **Google Apps Script error**: {error_code} — {error_message}
- `telegram.send_error`
  > (tidak dikirim ke Telegram, tapi dicatat di `telegram_notification_logs.last_error` agar dipantau operator lewat dashboard).

---

## 6. Retry Policy

### Backup

| Kondisi | Tindakan |
| --- | --- |
| attempt_number < `BACKUP_MAX_ATTEMPTS_PER_DAY` (3) | Retry di hari yang sama, interval exponential backoff minimal 1 menit, maksimal 30 menit. |
| attempts_today = 3 dan day_index < `BACKUP_MAX_RETRY_DAYS` (5) | `status='failed_for_day'`, tunggu cron `daily_backup_retry` besok, day_index++, attempts_today reset ke 0. |
| day_index = 5 dan masih gagal | `status='failed_final'`, kirim `backup.failed_final` ke Telegram, STOP. |
| `error='INVALID_SECRET'` atau `PAYLOAD_MALFORMED` | Stop retry, kirim `cron.error` + log. |

### Purge

- Sama polanya (3 × 5).
- Sebelum mulai purge, Worker cek:
  - `SELECT status, backup_verified FROM backup_runs WHERE target_month = ?`
  - Jika `status != 'success'` → `purge_runs.status='blocked_by_backup_failure'`, kirim `purge.blocked_by_backup_failure`.

---

## 7. Purge Rule

1. **Hanya jalan setelah backup success.** Dienforce di Worker query.
2. **Target bulan** = bulan paling awal yang keluar dari retention window (`lifecycle.getTargetBackupMonth`).
3. Urutan tabel yang dipurge (mulai dari child ke parent agar FK tidak melanggar):
   - `telegram_notification_logs` (`retention_month <= target`, `backup_status='backed_up'`).
   - `notifications`.
   - `analytics_snapshots`.
   - `realtime_outbox`.
   - `activity_logs`.
4. Setelah delete, update `purge_runs.rows_deleted` dan `purge_run_attempts`.
5. Kirim `purge.success`.

---

## 8. Contract Versioning

- Payload versi 1 — implisit (tidak ada field `version`).
- Jika payload berubah incompatible, tambahkan field `"contract_version": 2` dan GAS harus handle dua versi minimal selama 1 bulan migrasi.
- Tambah field baru yang nullable → kompatibel mundur, tidak perlu bump versi.

---

## 9. Checklist Kontrak untuk Tahap 15

- [ ] GAS `doPost(e)` memvalidasi shared secret dan payload schema.
- [ ] GAS menulis satu sheet per `table_name`, membuat spreadsheet baru per `target_month` + `workspace_id`.
- [ ] GAS mengembalikan response sesuai skema success/failure.
- [ ] Worker menyimpan response mentah ke `backup_run_attempts.response_json`.
- [ ] Worker update `backup_items` per tabel (row_count, status, checksum).
- [ ] Worker kirim Telegram untuk start/success/failed_* sesuai state.
- [ ] Purge worker membaca `backup_runs` sukses yang belum dipurge.
- [ ] Purge worker update `backup_status='purged'` sebelum/saat DELETE.
- [ ] Telegram sender menggunakan bot token dari `TELEGRAM_BOT_TOKEN` (Worker Secret).
- [ ] Jangan log payload Telegram yang sensitif (mis. URL Sheets lengkap) ke console umum; simpan di `telegram_notification_logs.message_text` saja.
