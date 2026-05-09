---
inclusion: always
---

# Steering: Media Upload (ImgBB + ImageKit Fallback)

## Prinsip

1. **ImgBB adalah primary provider.**
2. **ImageKit adalah fallback provider.**
3. **Metadata file tetap di D1** (tabel `attachments`). D1 adalah authoritative list lampiran, bukan ImgBB/ImageKit.
4. **API key tidak pernah di frontend.** Worker bertindak sebagai proxy.
5. **Upload wajib dicek permission** (`card.upload_attachment`).
6. **Upload wajib masuk activity_logs** dengan action `card.attachment.uploaded`.
7. **Upload wajib emit realtime event** via outbox.
8. **Tidak ada upload binary ke RTDB atau D1.** Binary hanya di ImgBB/ImageKit.

## Flow Upload

```
Frontend:
  1. User pilih file via <input type="file"> atau drag-drop ke card.
  2. Validasi client-side: MIME type whitelist, size max 10 MB.
  3. Generate action_id (UUID) dan attachment_id (UUID).
  4. Tampilkan placeholder attachment dengan progress bar (optimistic).
  5. POST multipart ke Worker /api/cards/:card_id/attachments
     body: file, attachment_id, action_id, card_id
     headers: Authorization: Bearer <ID token>

Worker:
  6. Middleware: CORS + rate limit + verify ID token + load user context.
  7. Load card, load board.
  8. Permission check: card.upload_attachment.
  9. Validasi file:
     - MIME type whitelist (lihat di bawah).
     - Size <= configured max.
     - Sanitize filename (hapus path separators, limit panjang, strip unicode control chars).
     - Reject extension berbahaya (.exe, .bat, .sh, .cmd, .ps1, script aktif).
  10. Try upload ke ImgBB:
      - POST https://api.imgbb.com/1/upload dengan API key.
      - Timeout 20 detik.
      - Sukses → metadata (url, display_url, delete_url, thumb.url, size).
      - Gagal (5xx, timeout, network) → fallback.
  11. Try ImageKit jika ImgBB gagal:
      - POST ke https://upload.imagekit.io/api/v2/files/upload.
      - Auth: HTTP Basic dengan private key.
      - Timeout 20 detik.
      - Sukses → metadata (url, fileId, name, size, mime).
      - Gagal → return 502 dengan pesan Bahasa Indonesia.
  12. Dalam db.batch:
      - INSERT attachments (id, card_id, provider, url, delete_url, file_size, mime_type, filename, uploaded_by, created_at).
      - INSERT activity_logs (action='card.attachment.uploaded', ...).
      - INSERT realtime_outbox (envelope dengan payload attachment metadata).
  13. Respond JSON: attachment metadata.

Frontend:
  14. Response sukses → replace placeholder dengan real attachment.
  15. Response gagal → hapus placeholder, tampilkan toast Bahasa Indonesia.
```

## MIME Type Whitelist

Default whitelist (boleh disesuaikan per plan):

### Images (primary use case)
- `image/jpeg`
- `image/png`
- `image/webp`
- `image/gif`
- `image/svg+xml` (dengan sanitasi XML tambahan, atau disable by default)

### Documents
- `application/pdf`
- `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (docx)
- `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (xlsx)
- `application/vnd.openxmlformats-officedocument.presentationml.presentation` (pptx)
- `application/msword` (doc)
- `application/vnd.ms-excel` (xls)
- `text/plain`
- `text/csv`
- `application/json`

### Blacklist (selalu tolak)
- `application/x-msdownload` (.exe)
- `application/x-msdos-program`
- `application/x-shellscript`
- `text/x-shellscript`
- Apa pun yang ekstensinya: `.exe`, `.bat`, `.cmd`, `.sh`, `.ps1`, `.vbs`, `.js`, `.jar`, `.app`, `.msi`, `.dmg`, `.iso`, `.com`, `.scr`.

## Size Limits

- **Default**: 10 MB per file.
- **Max total per card**: 100 MB (sum dari `attachments.file_size` yang belum deleted).
- **Max total per board**: 5 GB (Tahap 15+ untuk quota management).

Limit di-enforce:
- Client-side sebagai pre-check UX.
- Server-side sebagai gerbang keras (jangan trust client).

## Metadata yang Disimpan di D1

Tabel `attachments` (draft):

```sql
CREATE TABLE attachments (
  id TEXT NOT NULL PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  board_id TEXT NOT NULL REFERENCES boards(id),
  provider TEXT NOT NULL CHECK (provider IN ('imgbb','imagekit')),
  external_id TEXT,              -- ImgBB image id atau ImageKit fileId
  url TEXT NOT NULL,             -- URL public
  thumb_url TEXT,                -- URL thumbnail (jika ada)
  delete_url TEXT,               -- URL untuk menghapus di provider (ImgBB)
  filename TEXT NOT NULL,        -- sanitized original filename
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,    -- bytes
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE INDEX idx_attachments_card ON attachments(card_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_attachments_board ON attachments(board_id) WHERE deleted_at IS NULL;
```

## Delete Attachment Flow

```
1. Permission check: card.upload_attachment (atau role admin/owner).
2. Soft delete di D1: UPDATE attachments SET deleted_at = ? WHERE id = ?
3. Insert activity_logs (action='card.attachment.deleted').
4. Insert realtime_outbox.
5. Async (via cron purge): setelah 30 hari, hard delete + call provider delete API.
   - ImgBB: GET delete_url.
   - ImageKit: DELETE https://api.imagekit.io/v1/files/{fileId}.
6. Commit transaksi D1; call provider delete tidak wajib atomic.
```

Jika provider delete gagal, tetap hard-delete row D1 (binary jadi orphan di provider, dicleanup manual bila perlu).

## Failure Handling

| Skenario | Respon |
| --- | --- |
| File terlalu besar | 413 Payload Too Large — *"Ukuran file melebihi batas maksimum 10 MB."* |
| MIME type ditolak | 415 Unsupported Media Type — *"Tipe file tidak diizinkan."* |
| Permission denied | 403 — *"Anda tidak memiliki izin untuk mengunggah lampiran."* |
| ImgBB & ImageKit keduanya gagal | 502 — *"Layanan unggah sedang tidak tersedia. Silakan coba lagi nanti."* |
| Card tidak ditemukan / sudah dihapus | 404 — *"Kartu tidak ditemukan."* |
| Rate limit tercapai | 429 — *"Terlalu banyak unggahan. Silakan tunggu sebentar."* |

Retry strategy:
- Frontend: jangan auto-retry untuk upload (user-initiated).
- Worker ke ImgBB: 1 attempt (tidak retry, langsung fallback).
- Worker ke ImageKit: 1 attempt.
- Reason: user lebih tahu kapan mau retry; otomatisasi retry bisa double-upload.

## Keamanan

1. **API keys di Cloudflare Worker Secret** (`wrangler secret put IMGBB_API_KEY`). Jangan di `wrangler.toml`.
2. **Jangan expose provider internal ID** ke user publik kalau tidak perlu. URL public ImgBB cukup.
3. **Jangan pasang `delete_url` langsung di frontend.** Frontend hit endpoint Worker `/attachments/:id` untuk delete, Worker yang panggil provider.
4. **Sanitize filename** sebelum disimpan:
   - Hapus path separator (`/`, `\`).
   - Limit panjang 200 karakter.
   - Strip non-printable dan control characters.
   - Replace atau remove karakter yang problematik di URL.
5. **Content-Type validation**: baca magic bytes dari file (sniffing), jangan hanya trust `Content-Type` header dari client. Minimal untuk image.
6. **CSP**: frontend set `img-src` hanya allow `https://i.ibb.co` dan `https://ik.imagekit.io` (dan host lain yang whitelisted).
7. **Jangan proxy download** — URL public langsung dari provider cukup.

## PII / Sensitive Content

- Upload tidak dienkripsi at-rest oleh provider (ImgBB free tier khususnya). Jangan dokumentasikan sebagai "aman untuk data rahasia".
- Untuk organisasi yang butuh private storage, evaluasi R2 di Tahap 16 (tidak mengubah stack utama sekarang).

## Aturan Pengembangan

1. **Jangan upload langsung dari frontend ke ImgBB/ImageKit.** Harus via Worker.
2. **Jangan expose ImgBB/ImageKit API key di bundle frontend.** Cek setelah build dengan grep.
3. **Jangan skip permission check.** Meski user upload ke card milik sendiri, tetap cek.
4. **Jangan skip activity log.** Attachment upload wajib dilog.
5. **Jangan simpan binary di D1 (BLOB).** D1 bukan untuk binary besar.
6. **Jangan pakai provider lain** (Cloudinary, Uploadcare, UploadThing) tanpa approval.
