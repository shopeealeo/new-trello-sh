# Spec Tahap 4.1 — Media Capture, R2, Telegram Photo, Internal Chat, dan Tag Routing

> Addendum untuk Tahap 4. Dokumen ini menjabarkan desain tiga jalur media (Telegram, R2, internal chat), sistem routing berdasarkan label, ruang obrolan internal bergaya Slack, serta perilaku list (collapse, move ke board lain). Runtime Worker/UI/cron belum dibangun; Tahap 4.1 hanya menambah `migrations/0002_media_chat_routing.sql`, shared types, validator, dan dokumentasi.

---

## 1. Ringkasan Fitur

Saat user mengambil foto dari kamera HP di dalam sebuah kartu (Card drawer), New Trello mengantarkan foto ke tiga tujuan sekaligus:

1. **Telegram** — photo send (bukan link) ke target sesuai label routing + default chat.
2. **Cloudflare R2** — temporary source, aman bila ImgBB gagal.
3. **Internal Chat Room** — pesan chat otomatis dengan thumbnail + referensi kartu.

Ketiga jalur tersebut baru dijalankan **setelah** user menutup/minimize card drawer (`card_edit_session_finalized`), bukan saat foto dipilih. Setelah ImgBB sukses, view beralih ke URL ImgBB sebagai canonical. R2 dibersihkan dengan delay aman.

Label/tag card berperan sebagai "routing rule" — memilih target Telegram dan ruang chat mana yang menerima media.

---

## 2. Alur Kamera HP → Session → Delivery

```
User ambil foto dari kamera HP
    │
    ▼
Frontend masukkan attachment ke card drawer
(status = draft dalam media_capture_sessions/items)
    │
    ▼
User mengedit (title, label, move list, comment, dst)
    │
    ▼
User close/minimize card drawer
    │
    ▼
Frontend POST /media/sessions/:id/finalize
    │
    ▼ Worker:
1. kumpulkan attachment yang masuk session
2. susun final_snapshot_json
3. insert media_delivery_jobs:
     - store_to_r2 (jika belum)
     - telegram_send_photo (per label route target)
     - create_chat_message (per chat room target)
     - upload_to_imgbb
4. insert activity_logs + realtime_outbox
5. respond ke frontend
    │
    ▼
Background worker memproses jobs:
    - R2 object dibuat
    - Telegram photo dikirim langsung (caption snapshot)
    - Chat message dibuat dengan view R2
    - ImgBB upload berjalan
    - Saat ImgBB success → canonical beralih
      chat message URL di-update ke ImgBB
      card view memakai ImgBB
      delete_r2_after_success dijadwalkan
```

**Catatan:**

- Attachment yang sudah masuk frontend → Worker di-persist ke `attachments` + `media_capture_items` dengan status `draft`. Jaringan hilang tidak menghilangkan state.
- Jika session tidak pernah `finalize` dan sudah melewati timeout, cron mark `expired` dan ke-`cancelled` item-nya.

---

## 3. Mengapa Pengiriman Ditunda Sampai `card_edit_session_finalized`

- **Konsistensi snapshot**: Telegram caption + chat preview perlu judul/label/position **final**. Jika dikirim saat foto dipilih, user masih bisa edit → foto terkirim dengan metadata setengah jadi.
- **Mengurangi noise**: User sering meng-upload lalu menghapus dalam satu sesi edit. Menunggu close menekan jumlah event.
- **Rate limit friendly**: Satu session = satu batch delivery, bukan satu per aksi kecil.
- **Debounce UX**: Aktivitas ketik/klik tidak memicu outbound request.

---

## 4. Telegram Photo Send Behavior

- **Metode**: `sendPhoto` Bot API dengan `multipart/form-data` ke `api.telegram.org/bot<token>/sendPhoto`.
- **Body**: `chat_id`, `photo` (stream dari R2 atau payload upload), `caption`, `parse_mode=HTML` atau `MarkdownV2`.
- **Token**: `TELEGRAM_BOT_TOKEN` Worker Secret. Tidak pernah di D1, tidak pernah di frontend.
- **Retry**: 3 attempts/hari, hingga hari ke-7; setelah itu `failed_final` dan Telegram notifikasi error system dikirim.

## 5. Telegram Caption Snapshot

Template (Bahasa Indonesia):

```
📎 <b>{card.title}</b>
📋 Papan: {board.name}
🗂️ Daftar: {list.name}
🏷️ Label: {labels[0].name}{ | dst }
👤 Pengunggah: {uploader.display_name}
🔗 {deep_link_uri}
```

- Caption dibentuk saat finalize; disimpan di `final_snapshot_json`.
- Jika label lebih dari 3, potong dengan "…".
- Escape karakter sesuai mode parse.

## 6. Mengapa Telegram Tidak Live-Update

- Telegram `editMessageCaption` terbatas untuk pesan yang dikirim bot, perlu tracking `message_id` per target.
- Kebocoran metadata historis: mengedit caption di Telegram dapat membingungkan penerima yang sudah meng-screenshot.
- Snapshot konsisten dengan prinsip *audit trail*: Telegram berfungsi sebagai jejak permanen saat close drawer.
- Jika kelak dibutuhkan sinkronisasi, kita bisa tambah `telegram_sent_message_id` di `media_delivery_jobs` dan job `update_telegram_caption`. Belum MVP.

## 7. Internal Chat Live Preview Behavior

- Chat message punya `card_snapshot_json` untuk fallback saat card dihapus.
- Tampilan aktif membaca `cards` via `card_id` → preview judul, posisi, list terbaru dapat live-update.
- Saat ImgBB berhasil, job `update_chat_attachment_url` menimpa `chat_message_attachments.current_provider='imgbb'` + `current_url` → FE langsung menampilkan ImgBB.

---

## 8. R2 Temporary Storage

- Bucket: `R2_BUCKET_NAME` (env + wrangler binding).
- Object key: `attachments/{yyyy}/{mm}/{attachment_id}.{ext}`.
- Metadata R2 disimpan di `attachment_provider_assets` dengan `provider='r2'`.
- Life cycle:
  1. Saat finalize, job `store_to_r2` menulis object. Status `success` + attachment.`r2_status='stored'`.
  2. Chat message awalnya menunjuk URL R2 (atau path signed).
  3. Job `upload_to_imgbb` membaca dari R2 → upload ke ImgBB.
  4. Saat ImgBB sukses & diverifikasi, `attachments.canonical_provider='imgbb'`, `canonical_url=...`.
  5. Job `update_chat_attachment_url` → chat message pindah ke ImgBB.
  6. Job `delete_r2_after_success` dijadwalkan `now() + R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS` (default 24 jam).
- **Jangan hapus R2 sebelum ImgBB sukses.** Jika ImgBB failed_final, R2 tetap menjadi source. Telegram sudah terkirim (jika Telegram sukses), jadi tetap aman untuk user.

## 9. ImgBB Canonical Replacement

- `attachments.canonical_provider` + `canonical_url` adalah "URL yang dipakai UI/frontend".
- Sebelum ImgBB sukses: `canonical_provider='r2'`, `canonical_url=<R2 public URL>`.
- Sesudah ImgBB sukses: `canonical_provider='imgbb'`, `canonical_url=<ImgBB URL>`.
- `source_provider` / `source_url` mempertahankan nilai awal (R2) untuk audit dan fallback.
- `attachment_provider_assets` tetap menyimpan semua provider (R2 + ImgBB + ImageKit fallback) untuk debugging.

## 10. Retry ImgBB: 3× per Hari × 7 Hari

- Default `max_attempts_per_day=3`, `max_retry_days=7` → maksimum 21 attempts.
- Scheduler: `next_retry_at` naik secara exponential backoff (1 menit, 5 menit, 30 menit) dalam satu hari.
- Setelah `attempts_today=3`, job `failed_for_day`. Cron daily retry menaikkan `day_index` besok, reset `attempts_today`.
- Setelah `day_index=7`, status `failed_final` → R2 **tidak** dihapus, Telegram notifikasi error system, `attachments.upload_status='failed_final'`.

## 11. R2 Deletion After ImgBB Success

- Job `delete_r2_after_success`:
  - `next_retry_at = imgbb_success_at + R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS * 3600 * 1000`.
  - Saat dijalankan, verifikasi ulang:
    - `attachments.canonical_provider='imgbb'`
    - `attachment_provider_assets(provider='imgbb', status='success')` ada
    - ImgBB URL bisa diakses HEAD (opsional Tahap 15).
  - Jika cek gagal, jangan hapus → set `failed`, escalate ke ops.
  - Jika aman, DELETE object R2 → `attachment_provider_assets` (R2 row) status → `deleted`, `deleted_at=now()`.

---

## 12. Label / Tag Routing

### Struktur

```
workspaces ── boards ── labels
                         │
                         └── label_routes (workspace/board-scope)
                               │
                               └── label_route_targets (1..N)
                                     │
                                     ├── target_type=telegram_* → telegram_targets.id
                                     └── target_type=chat_room → chat_rooms.id
```

### Aturan

- Satu label bisa punya banyak rute (misal `route_name='Urgent Telegram Grup'` + `route_name='Urgent Chat Room'`).
- Satu rute bisa punya banyak target.
- `board_id NULL` = rute berlaku workspace-wide; `board_id != NULL` = override untuk board tertentu.
- Ketika card di-finalize dengan label `L`, Worker:
  1. Cari `label_routes` aktif untuk workspace + board (board-specific mengalahkan workspace-wide).
  2. Untuk setiap rute, ambil `label_route_targets` aktif.
  3. Hasil gabungkan dengan default (misal chat room board-level).
  4. Dedup berdasarkan `(target_type, target_id)` agar satu target tidak dapat dua delivery.
  5. Enqueue `media_delivery_jobs` per target.

### Edit Label

- Nama, warna (soft stabilo), `color_name`, `color_hex`, `text_color_hex`, `position`, `is_active` dapat diubah.
- Perubahan masuk `activity_logs` kategori `edits` atau `structure_changes`.

---

## 13. Telegram Target Routing

- `telegram_targets` menyimpan `chat_id` (user / group / channel).
- Dikelompokkan per workspace, opsional per board.
- `target_name` = label ramah (e.g. "Tim Desain WA", "Grup Operasional").
- `enabled=0` mematikan sementara tanpa hapus.
- Tabel ini tidak menyimpan bot token.

---

## 14. Internal Chat Room Routing

- Chat room bisa jadi target dari `label_route_targets(target_type='chat_room')`.
- Pesan otomatis: `chat_messages.source_type='label_route'`, `source_id=<route_id>`.
- `message_type='image'` dengan satu `chat_message_attachments`.
- Jika label digunakan saat card baru dibuat, Worker tetap menunggu session finalize sebelum enqueue job (tidak ada "live ping" setiap edit).

---

## 15. Chat Room Permission

Permission key (di `packages/shared/src/permissions.ts`):

- `chat.room.view`
- `chat.room.send_message`
- `chat.room.reply`
- `chat.room.delete_own_message`
- `chat.room.delete_any_message`
- `chat.room.manage_members`
- `chat.room.manage_settings`
- `chat.room.view_history`
- `chat.room.attach_file`

### Default per Role

| Permission | room_owner | room_admin | moderator | member | commenter | viewer |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `chat.room.view` | Ya | Ya | Ya | Ya | Ya | Ya |
| `chat.room.send_message` | Ya | Ya | Ya | Ya | Tidak | Tidak |
| `chat.room.reply` | Ya | Ya | Ya | Ya | Ya | Tidak |
| `chat.room.delete_own_message` | Ya | Ya | Ya | Ya | Tidak | Tidak |
| `chat.room.delete_any_message` | Ya | Ya | Ya | Tidak | Tidak | Tidak |
| `chat.room.manage_members` | Ya | Ya | Tidak | Tidak | Tidak | Tidak |
| `chat.room.manage_settings` | Ya | Tidak | Tidak | Tidak | Tidak | Tidak |
| `chat.room.view_history` | Ya | Ya | Ya | Ya | Ya | Ya |
| `chat.room.attach_file` | Ya | Ya | Ya | Ya | Tidak | Tidak |

- `external_client` (role workspace) **tidak** otomatis punya akses room internal. Harus diundang eksplisit + permission override `chat.room.view`/`reply`.
- `chat_room_permission_overrides` pakai prioritas: `deny > allow > role default > deny fallback`, konsisten dengan permission model Tahap 3.

---

## 16. List Collapse Behavior

- `user_list_preferences(user_id, list_id, is_collapsed)` — satu row per user per list.
- Collapse per user berarti kolom yang di-collapse user A tetap terbuka untuk user B.
- UI menampilkan "Daftar X · (n kartu)" saat collapsed; `n` dihitung dari `cards` aktif untuk list tersebut. Perhitungan boleh dilakukan di fetch board (Tahap 11).
- "Collapse all" adalah helper FE: update banyak row `user_list_preferences`. Tidak butuh endpoint khusus.
- Permission: `list.preference.update_own` (user selalu boleh; tidak diakses lintas user).

---

## 17. Move List to Another Board

- Endpoint masa depan (Tahap 11): `POST /lists/:id/move` dengan body `{ target_board_id, new_position }`.
- Permission required: `list.move_to_board` (baru).
- Validasi:
  - Target board aktif dan dalam workspace yang sama.
  - User punya akses ke kedua board (source & target) dengan `list.move`.
- Efek:
  - `lists.board_id` berubah.
  - `cards.board_id` ikut berubah untuk semua card di list (bulk update).
  - `activity_logs` kategori `structure_changes` di source dan target board.
  - `realtime_outbox` event di kedua board.
- Tabel tidak perlu kolom baru — FK `board_id` sudah ada; perubahan dilakukan via UPDATE atomik.

---

## 18. Activity Logs yang Wajib

- `media.capture.session.opened` — saat drawer dibuka (opsional; boleh di-off untuk hemat log).
- `media.capture.session.finalized` — saat finalize dipanggil.
- `media.capture.session.expired` — oleh cron.
- `attachment.uploaded` — state awal, `provider='r2'`.
- `attachment.canonical_changed` — saat canonical berpindah ke ImgBB.
- `attachment.delivery.telegram_sent` — saat telegram_send_photo sukses.
- `attachment.delivery.telegram_failed_final` — setelah 7 hari retry gagal.
- `attachment.provider.r2_deleted` — setelah delete_r2_after_success.
- `label.route.created/updated/enabled/disabled/deleted`.
- `telegram.target.created/updated/enabled/disabled/deleted`.
- `chat.room.created/updated/archived/deleted`.
- `chat.room.member.added/removed/role_changed`.
- `chat.room.permission.overridden/override_removed`.
- `chat.message.created/updated/deleted`.
- `list.moved_to_board`.
- `list.preference.updated` (opsional per user, cukup dicatat minimal).

Semua entry pakai `visibility_scope` yang sesuai — notif delivery internal biasanya `internal` atau `workspace_members`. Jangan expose URL R2 signed ke `external_client`.

---

## 19. Realtime Events yang Wajib

Mengikuti envelope di `realtime-envelope.md`:

- `entity_type='attachment'` dengan action `created`, `updated`, `canonical_changed`, `deleted`.
- `entity_type='card'` dengan action `session_finalized` (payload ringkas).
- `entity_type='chat_message'` dengan action `created`, `updated`, `deleted`.
- `entity_type='chat_room'` dengan action `created`, `member_changed`, `archived`.
- `entity_type='label'` dengan action `updated`, `route_changed`.
- `entity_type='list'` dengan action `moved_to_board`, `collapsed_changed` (opsional per-user).

Event `chat_message.updated` dipakai untuk update URL saat canonical pindah ke ImgBB.

---

## 20. Tahap Implementasi Nanti

| Tahap | Pekerjaan |
| --- | --- |
| **Tahap 5** | Firebase Auth Verification. Tidak terkait media routing. |
| **Tahap 6** | Permission engine dengan permission keys baru dari 4.1. |
| **Tahap 7/8** | CRUD workspace/board/label. Label warna + position. |
| **Tahap 11** | Kanban MVP: `list.move_to_board` + `user_list_preferences` collapse. |
| **Tahap 12** | Realtime outbox publishing untuk event media/chat. |
| **Tahap 13** | Chat room UI + activity log UI. |
| **Tahap 14** | Runtime upload ImgBB + ImageKit fallback + R2 staging + label routing dispatch + Telegram `sendPhoto`. |
| **Tahap 15** | Cron retry ImgBB, cron `delete_r2_after_success`, cron expire media session, Telegram notifikasi system (backup/purge — terpisah dari media routing). |
| **Tahap 16** | Testing + security review + deployment. |

---

## Lampiran — Diagram Teks

```
[User ambil foto]
       │
       ▼
[Attachment DRAFT] (attachments + media_capture_items status=draft)
       │
       ▼
[Card drawer close/minimize]  ─►  POST /media/sessions/:id/finalize
       │
       ▼
[Final snapshot JSON]
       │
       ├─► media_delivery_jobs: store_to_r2  ──► R2 object
       ├─► media_delivery_jobs: telegram_send_photo ──► Telegram Bot API
       ├─► media_delivery_jobs: create_chat_message ──► chat_messages + chat_message_attachments (current_provider='r2')
       └─► media_delivery_jobs: upload_to_imgbb ──► ImgBB
                                                        │
                                                        ▼
                                          [ImgBB success verified]
                                                        │
                                                        ├─► attachments.canonical_provider='imgbb'
                                                        ├─► job update_chat_attachment_url ──► chat_messages pindah URL
                                                        └─► job delete_r2_after_success (delay 24h) ──► R2 object dihapus
```
