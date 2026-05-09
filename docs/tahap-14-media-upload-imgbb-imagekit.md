# Tahap 14 — Media Upload, R2, ImgBB, dan ImageKit Fallback

> Status: ✅ Selesai.
>
> Tahap ini mengaktifkan pipeline lampiran kartu yang aman: berkas
> dari file picker / kamera HP disimpan ke Cloudflare R2 sebagai sumber
> sementara, lalu job internal mendorongnya ke ImgBB sebagai canonical URL
> (atau ke ImageKit bila ImgBB gagal). R2 baru dihapus setelah canonical
> provider sukses dan jeda minimal terpenuhi. Tidak ada migrasi schema baru
> — kolom-kolom yang dipakai sudah tersedia dari Tahap 4 dan Tahap 4.1.

---

## 1. Ringkasan Tahap 14

- Tidak ada migrasi baru. Worker memakai `attachments`, `attachment_provider_assets`,
  `media_delivery_jobs`, `activity_logs`, `realtime_outbox` yang diperkenalkan
  di migrasi `0001_init.sql` + `0002_media_chat_routing.sql`.
- Binding R2 `MEDIA_BUCKET` ditambahkan di `wrangler.toml` (bucket dev
  `new-trello-media-dev`). Penyimpanan bersifat privat; berkas diakses via
  endpoint Worker ter-autentikasi, bukan URL R2 publik.
- Worker menerima endpoint baru: `GET/POST /cards/:cardId/attachments`,
  `GET /attachments/:id`, `GET /attachments/:id/file`, `DELETE /attachments/:id`,
  `POST /internal/media/process`.
- Frontend memperoleh panel lampiran pada tampilan kartu (`?card=<id>` di
  URL papan), tombol ambil dari kamera (`input[type=file][capture]`), tombol
  pilih berkas, pratinjau, lightbox, dan status badge (Sementara, Diproses,
  Sumber final, Gagal).
- Semua mutasi media menempel ke pola Tahap 7–13: `requirePermission`,
  `activity_logs` + `realtime_outbox` dalam satu `db.batch([...])`, soft
  delete, dan idempoten berdasarkan `mutation_id`.
- 303 unit tests Worker pass (40 tes baru: validasi media, R2 object key,
  ImgBB/ImageKit client, retry math, attachment view, route registration).

## 2. Upload flow

```
user pilih berkas / ambil foto kamera
  └─ frontend optimistic (URL.createObjectURL)
       └─ POST /cards/:cardId/attachments (multipart/form-data)
            ├─ requirePermission('card.upload_attachment')
            ├─ validasi mime, ukuran, magic bytes
            ├─ R2.put(object_key = workspaces/.../attachments/:id/:safe_filename)
            ├─ INSERT attachments (source/r2/pending)
            ├─ INSERT attachment_provider_assets (provider='r2', status='stored')
            ├─ INSERT media_delivery_jobs (upload_to_imgbb, pending)
            ├─ INSERT activity_logs (attachment.created)
            └─ INSERT realtime_outbox (entity_type='attachment', action='created')
```

Frontend memakai `FormData` dan **tidak** menyetel Content-Type manual (browser
memproduksi boundary multipart). `mediaStore.upload` menambahkan entry
optimistic ke state, kemudian menggantinya dengan payload server setelah
response sukses.

## 3. R2 temporary storage

- Binding: `MEDIA_BUCKET` (R2 bucket). `env.R2_BUCKET_NAME` dipakai sebagai
  metadata audit saja.
- Object key: `workspaces/{workspace_id}/boards/{board_id}/cards/{card_id}/attachments/{attachment_id}/{safe_filename}`.
  Nama berkas di-sanitasi (karakter `/`, `\`, spasi, control char, dan dot
  berulang diganti `_`; ekstensi berbahaya di-reject).
- `r2-storage-service.ts` satu-satunya modul yang menyentuh binding R2.
- Object menyimpan `customMetadata` minimal untuk audit (`attachment_id`,
  `workspace_id`, `board_id`, `card_id`, `uploaded_by`, `mutation_id`).

## 4. Authenticated R2 proxy

`GET /attachments/:id/file` bertindak sebagai proxy R2 ter-autentikasi:

- Middleware `requireFirebaseAuth` + cek `card.view` di atas kartu terkait.
- Jika canonical URL sudah tersedia di provider publik (ImgBB/ImageKit),
  endpoint melakukan redirect 302 ke URL tersebut. Jika belum, Worker
  stream body R2 dengan header `Content-Type` sesuai MIME yang tercatat.
- Header response: `Cache-Control: private, max-age=300`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `Content-Disposition: inline`.
- Object key tidak pernah dikembalikan sebagai URL publik.

## 5. ImgBB primary provider

- `imgbb-service.ts` memanggil `POST https://api.imgbb.com/1/upload` dengan
  API key di query string (bukan body) agar tidak ter-log oleh middleware
  manapun.
- `AbortController` memaksa timeout 20 detik.
- Response dinormalisasi jadi `{ provider, url, thumbnail_url, provider_file_id, raw }`
  tanpa menyisipkan API key atau delete_url di field raw.
- Status HTTP 5xx dan 429 ditandai retryable; 4xx lain ditandai non-retryable
  dan memicu percobaan fallback.

## 6. ImageKit fallback provider

- `imagekit-service.ts` memakai endpoint `POST /api/v1/files/upload` dengan
  HTTP Basic `base64(privateKey + ':')`. Private key ada di Worker Secret,
  tidak pernah masuk ke respons JSON ke klien.
- Trigger fallback: primary (ImgBB) gagal `failed_final`, atau provider
  primary dikonfigurasi sebagai `imagekit`. Konfigurasi dikontrol oleh env
  `MEDIA_PROVIDER_PRIMARY`/`MEDIA_PROVIDER_FALLBACK`.

## 7. Media delivery jobs

Tabel `media_delivery_jobs` menjalankan pipeline:

- `upload_to_imgbb` → mendorong R2 ke ImgBB, tulis `attachment_provider_assets`
  tidak perlu lagi (canonical tersimpan di kolom `attachments.canonical_*`).
- `upload_to_imagekit` → fallback jika primary final gagal.
- `delete_r2_after_success` → dijadwalkan `R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS`
  jam setelah canonical aktif. Delay default 24 jam.

Setiap job menyimpan: `attempts_today`, `total_attempts`, `day_index`,
`max_attempts_per_day`, `max_retry_days`, `next_retry_at`, `last_error`,
`status`.

## 8. Retry policy 3x per hari sampai 7 hari

`media-job-service.ts` → `computeNextRetryState`:

- Gagal ke-1 atau ke-2 dalam sehari → `status='pending'`, `next_retry_at = now + 5 menit`.
- Gagal ke-3 → `status='failed_for_day'`, `next_retry_at = now + 1 hari`,
  `day_index += 1`, `attempts_today = 0`.
- Setelah `day_index > max_retry_days` (default 7) → `status='failed_final'`
  dan `next_retry_at = null`. Baris activity `attachment.processing_failed`
  (kategori `attachments`, visibility `internal`) + outbox `updated` dengan
  `upload_status='failed_final'` ditulis untuk audit.
- `attachments.retry_count` dan `retry_day_index` diperbarui paralel agar UI
  dapat membacanya tanpa JOIN.

## 9. R2 delete-after-success policy

- Job `delete_r2_after_success` hanya dieksekusi bila
  `canonical_provider` bernilai `imgbb`/`imagekit` dan `canonical_url`
  tidak null.
- Jika dieksekusi lebih awal dari `scheduled_at`/`next_retry_at`, job
  dilewatkan tanpa menambah `total_attempts`.
- Setelah hapus R2 sukses, kolom `attachments.r2_status` menjadi `deleted`
  dan `r2_object_key` dinolkan.
- Baris `attachments` tidak pernah dihapus fisik oleh job ini.

## 10. Attachment API

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/cards/:cardId/attachments` | `card.view` |
| POST | `/cards/:cardId/attachments` | `card.upload_attachment` |
| GET | `/attachments/:attachmentId` | `card.view` (kartu induk) |
| GET | `/attachments/:attachmentId/file` | `card.view` (kartu induk) |
| DELETE | `/attachments/:attachmentId` | `attachment.moderate` atau owner dengan `attachment.delete_own` |
| POST | `/internal/media/process` | header `X-Media-Processor-Secret` |

Response menyertakan field: `upload_status`, `canonical_provider`,
`canonical_url`, `r2_status`, `imgbb_status`, `imagekit_status`,
`preview_url` (path relatif `/attachments/:id/file`), `retry_count`,
`retry_day_index`, `next_retry_at`, `last_error`, `uploaded_by_*`.

Delete payload: `{ mutation_id, expected_revision }` — soft delete, writes
activity + realtime outbox.

## 11. Attachment UI

Komponen di `apps/web/src/lib/components/media/`:

- `AttachmentPanel.svelte` — orkestrator: load, render grid, tampilkan
  uploading, lightbox, konfirmasi hapus.
- `AttachmentUploader.svelte` — header dengan tombol **Ambil dari Kamera**
  dan **Pilih Berkas**, plus hint batas ukuran.
- `CameraCaptureButton.svelte` — `input[type=file][capture=environment]`.
- `FilePickerButton.svelte` — `input[type=file]` dengan accept whitelist.
- `AttachmentGrid.svelte` + `AttachmentItem.svelte` — kartu berkas dengan
  pratinjau, status, dan menu aksi.
- `AttachmentPreview.svelte` — menampilkan canonical URL bila ada,
  selain itu memakai proxy R2 (fetch Bearer → object URL lokal).
- `AttachmentLightbox.svelte` — modal besar, tanpa library.
- `AttachmentStatusBadge.svelte` — label Bahasa Indonesia sesuai
  `upload_status`.
- `AttachmentActionsMenu.svelte` — Buka, Salin tautan, Hapus lampiran.

Semua teks menggunakan Bahasa Indonesia (Unggah → Unggah Lampiran, File →
Berkas, Preview → Pratinjau, Processing → Diproses).

## 12. Camera capture behavior

- Input HTML `<input type="file" accept="image/*" capture="environment">`.
  Desktop jatuh ke file picker tanpa error; Android akan membuka kamera
  belakang; iOS membuka pemilihan kamera/galeri.
- File yang dihasilkan dialirkan ke `mediaStore.upload(cardId, { source:
  'camera', file, filename })` dengan optimistic preview via
  `URL.createObjectURL`.

## 13. Activity log strategy

Action types yang ditulis Tahap 14:

- `attachment.created` — kategori `attachments`, visibility `board_members`.
- `attachment.deleted` — kategori `deletions`, visibility `board_members`.
- `attachment.provider_canonicalized` — kategori `attachments`,
  visibility `board_members`.
- `attachment.processing_failed` — kategori `attachments`,
  visibility `internal` (hanya auditor yang melihat detail).

`deep_link_uri` selalu relatif `/app/workspaces/{ws}/boards/{bd}?card={card}`.

## 14. Realtime outbox strategy

Entity `attachment` dengan aksi `created`, `updated`, `deleted`.
Payload menyertakan `attachment_id`, `card_id`, `canonical_provider`,
`canonical_url`, `thumbnail_url`, `upload_status`, `r2_status`,
`imgbb_status`, `imagekit_status`, `server_revision`. Frontend meneruskan
event `attachment` ke `mediaStore.applyRealtimeAttachmentEvent` di
`realtime-store.ts`. Event `created` memicu `mediaStore.load(cardId)` agar
listing refresh dari D1 source of truth.

## 15. Permission model

- Upload: `card.upload_attachment` (default allow untuk editor, manager,
  board_admin).
- View: `card.view`.
- Delete: `attachment.moderate` untuk role moderasi; `attachment.delete_own`
  untuk uploader sendiri (default allow untuk editor, manager, board_admin).
- Retry/manage: `media.attachment.retry_upload` / `media.attachment.manage_provider`
  disediakan namun tidak diekspos di UI Tahap 14 (operasi ini dijalankan via
  endpoint internal `POST /internal/media/process`).
- Frontend menyembunyikan tombol unggah/hapus berdasarkan hasil
  `GET /cards/:id/attachments` (`can_upload`, `can_moderate`); Worker tetap
  otoritatif.

## 16. Security rules

- Filename selalu di-sanitasi sebelum masuk ke R2 key.
- MIME whitelist: jpeg, png, webp, gif. SVG ditolak.
- Magic bytes dicek ulang di Worker (`looksLikeDeclaredImage`) agar MIME
  yang dideklarasikan benar-benar image tipe tersebut.
- Ekstensi berbahaya (.exe, .bat, .sh, .cmd, .ps1, .vbs, .js, .jar, .app,
  .msi, .dmg, .iso, .com, .scr, .html, .htm, .php, .pl, .py, .rb) ditolak.
- Semua SQL prepared statement; tidak ada interpolasi string.
- R2 tidak dihapus sebelum canonical provider sukses.
- `attachments` tidak pernah hard-delete; soft delete dengan `deleted_at`/`deleted_by`.
- Provider secrets (ImgBB API key, ImageKit private key) hanya dibaca di
  service provider; tidak pernah masuk `activity_logs`, `realtime_outbox`,
  `attachment_provider_assets`, atau response ke klien.
- Endpoint proxy `GET /attachments/:id/file` memverifikasi akses `card.view`
  terhadap kartu induk, bukan hanya keberadaan row.
- Endpoint `/internal/media/process` dilindungi secret dan bukan rute
  `requireFirebaseAuth` karena diintensikan untuk dipanggil cron Tahap 15
  atau operator internal.

## 17. Env variables

Ditambahkan di `.env.example` (placeholder saja):

```
R2_BUCKET_NAME="REPLACE_ME"
R2_PUBLIC_BASE_URL="REPLACE_ME"
R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS="24"
IMGBB_API_KEY="REPLACE_ME"
IMGBB_UPLOAD_URL="https://api.imgbb.com/1/upload"
IMAGEKIT_PUBLIC_KEY="REPLACE_ME"
IMAGEKIT_PRIVATE_KEY="REPLACE_ME"
IMAGEKIT_URL_ENDPOINT="REPLACE_ME"
IMAGEKIT_UPLOAD_URL="https://upload.imagekit.io/api/v1/files/upload"
MEDIA_PROCESSOR_SECRET="REPLACE_ME"
MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY="3"
MEDIA_UPLOAD_MAX_RETRY_DAYS="7"
MEDIA_MAX_FILE_SIZE_BYTES="10485760"
MEDIA_ALLOWED_MIME_TYPES="image/jpeg,image/png,image/webp,image/gif"
MEDIA_PROVIDER_PRIMARY="imgbb"
MEDIA_PROVIDER_FALLBACK="imagekit"
PUBLIC_MEDIA_MAX_FILE_SIZE_BYTES="10485760"
PUBLIC_MEDIA_ALLOWED_MIME_TYPES="image/jpeg,image/png,image/webp,image/gif"
```

`wrangler.toml` menambahkan:

```
[[r2_buckets]]
binding = "MEDIA_BUCKET"
bucket_name = "new-trello-media-dev"
```

## 18. Tests

40 tes baru (total **303/303 tests pass**):

- `apps/worker/src/media/__tests__/media-validation.test.ts` (14 kasus) —
  MIME whitelist, size limit, filename sanitation, mime sniff, validasi
  metadata + delete + process-request.
- `apps/worker/src/media/__tests__/r2-storage-service.test.ts` (3) —
  sanitasi object key.
- `apps/worker/src/media/__tests__/imgbb-service.test.ts` (3) — success
  normalisasi, retryable 5xx, guard key hilang.
- `apps/worker/src/media/__tests__/imagekit-service.test.ts` (3) — basic
  auth header, retryable 429, guard key hilang.
- `apps/worker/src/media/__tests__/media-job-service.test.ts` (3) — retry
  math: pending → failed_for_day → failed_final.
- `apps/worker/src/media/__tests__/attachment-service.test.ts` (5) —
  `toAttachmentView` mapping, deep link relatif.
- `apps/worker/src/media/__tests__/media-routes-static.test.ts` (3) —
  registrasi rute attachments / media processor.

Jalankan: `npm run test:worker`.

## 19. Batasan Tahap 14

- Tidak membangun cron trigger (ditunda Tahap 15).
- Tidak membangun Telegram photo routing runtime.
- Tidak membangun runtime chat room penuh.
- Tidak membangun Google Apps Script production code.
- Tidak mengubah RTDB rules production.
- Tidak ada OCR, transcoding, atau AI pipeline.
- Komentar kartu dan media belum berbagi lampiran (attach image di komentar
  tidak diaktifkan).

## 20. Kesiapan Tahap 15

- `media_delivery_jobs` sudah siap menerima cron retry otomatis;
  `runMediaProcessor` dapat langsung dipanggil dari `scheduled()`
  handler di Tahap 15.
- Envelope realtime `attachment.*` siap dipublish oleh publisher cron
  yang sama di Tahap 15 tanpa perubahan kontrak.
- Telegram photo send tetap didefinisikan sebagai `job_type` valid di
  schema; runtime akan diaktifkan bersama Telegram notifications Tahap 15.
- Google Sheets backup Tahap 15 tidak mengubah tabel media — hanya
  menambah `backup_status` sesuai retensi yang sudah ada.
