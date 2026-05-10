# Setup Google Apps Script Web App — Backup New Trello

> Dokumen ini menjelaskan cara memasang endpoint Google Apps Script Web App
> yang menerima payload backup dari Cloudflare Worker dan menulis data ke
> Google Sheets. Script produksi siap pakai ada di
> `scripts/google-apps-script/backup-webapp.gs`.

## 1. Prasyarat

- Akun Google dengan akses untuk membuat Spreadsheet dan Apps Script.
- Shared secret acak yang sama dengan `GAS_BACKUP_SHARED_SECRET` di
  Worker Secret.
- URL Web App setelah deploy dipasang sebagai `GAS_BACKUP_WEBAPP_URL`.

## 2. Langkah setup

1. Buka [sheets.google.com](https://sheets.google.com) dan buat spreadsheet
   baru (misal nama: `New Trello Backup`).
2. Catat ID spreadsheet. ID adalah string di URL antara `/d/` dan `/edit`.
3. Di spreadsheet tersebut buka **Extensions → Apps Script**.
4. Ganti kode default dengan isi file
   `scripts/google-apps-script/backup-webapp.gs` di repo ini.
5. Di Apps Script editor, buka **Project Settings (ikon roda gigi) → Script
   properties** dan tambahkan:
   - `BACKUP_SHARED_SECRET` = sama dengan `GAS_BACKUP_SHARED_SECRET` Worker.
   - `SPREADSHEET_ID` = ID spreadsheet yang dicatat di langkah 2.
6. Klik **Deploy → New deployment → Web app** dengan pengaturan:
   - Description: `New Trello Backup Web App`.
   - Execute as: **Me**.
   - Who has access: **Anyone with the link**.
7. Salin URL Web App yang dihasilkan (bentuk
   `https://script.google.com/macros/s/XXXX/exec`).
8. Di mesin admin jalankan:
   ```sh
   wrangler secret put GAS_BACKUP_WEBAPP_URL --env production
   wrangler secret put GAS_BACKUP_SHARED_SECRET --env production
   ```
   Masukkan URL + secret yang sama. Ulangi untuk environment staging bila
   perlu.

## 3. Bagaimana worker mengirim

Worker (Tahap 15) akan memanggil `POST <URL>` dengan body:

```json
{
  "secret": "<GAS_BACKUP_SHARED_SECRET>",
  "backup_run_id": "<uuid>",
  "target_month": "YYYY-MM",
  "generated_at": 1234567890,
  "tables": [
    { "table_name": "activity_logs", "columns": [...], "rows": [...],
      "row_count": 100, "checksum": "sha256:..." }
  ],
  "metadata": { "app": "new-trello", "schema_version": 1,
    "retention_mode": "safe_current_state", "row_count": 100,
    "checksum": "sha256:..." }
}
```

Header `X-Backup-Secret` dikirim juga, tetapi GAS memverifikasi secret dari
body karena header custom tidak selalu terbaca di `doPost`.

Response sukses:

```json
{
  "ok": true,
  "spreadsheet_id": "...",
  "spreadsheet_url": "...",
  "sheets": [ { "table_name": "activity_logs", "row_count": 100 } ]
}
```

Response gagal: `{ "ok": false, "error": "...", "message": "..." }`.

## 4. Validasi secret

Script memakai constant-time compare untuk mencegah timing attack sederhana.
Jika secret kosong atau `SPREADSHEET_ID` belum diisi, response `GAS_NOT_CONFIGURED`
dikembalikan.

## 5. Sheet naming

Setiap tabel disimpan ke sheet `{table_name}_{target_month}` (contoh:
`activity_logs_2026-02`). Sheet dihapus isinya sebelum ditimpa sehingga
retry aman — satu `target_month` selalu berisi snapshot penuh bulan tersebut.

## 6. Troubleshooting

- **`INVALID_SECRET`**: pastikan Worker Secret `GAS_BACKUP_SHARED_SECRET`
  sama dengan Script Property `BACKUP_SHARED_SECRET`.
- **`GAS_NOT_CONFIGURED`**: belum mengisi `SPREADSHEET_ID`.
- **`PAYLOAD_MALFORMED`**: cek log Worker, biasanya body tidak valid JSON.
- **HTTP 200 tapi kosong**: pastikan deployment versi terbaru dipakai.
  Setiap perubahan script membutuhkan **Deploy → Manage deployments → Edit
  → New version** atau versi deploy dibuat ulang.
- **Quota eksekusi GAS**: retry hari berikutnya; Worker sudah mengurus
  retry 3x/hari hingga 5 hari.

## 7. Keamanan

- JANGAN commit secret ke repo.
- JANGAN taruh URL Web App asli di `.env.example`, `wrangler.toml`, atau
  dokumen publik. Pakai placeholder `REPLACE_ME`.
- JANGAN log body `secret`. Worker menyimpan hanya hash URL (`sha256:...`)
  di `backup_runs.gas_webapp_url_hash`.
- Pertimbangkan rotasi shared secret setiap 90 hari.
