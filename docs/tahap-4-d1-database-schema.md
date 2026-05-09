# Spec Tahap 4 — D1 Database Schema & Data Lifecycle Foundation

> Dokumen ini mendokumentasikan `migrations/0001_init.sql`, rancangan data lifecycle (retensi + backup + purge), dan fondasi Telegram notification. Tahap 4 **tidak** memasang cron runtime, Google Apps Script production code, atau Telegram sender penuh; itu di Tahap 15.
>
> **Addendum Tahap 4.1**: detail media capture (kamera HP → R2 → Telegram photo → ImgBB canonical), internal chat room, label/tag routing, dan list collapse/move dijabarkan di [`docs/tahap-4-1-media-chat-routing-design.md`](./tahap-4-1-media-chat-routing-design.md). Schema tambahannya di `migrations/0002_media_chat_routing.sql`.

---

## 1. Ringkasan Schema

Schema awal berisi **35 tabel** yang dikelompokkan dalam lima bagian:

1. **Identity & Access** — master_accounts, platform_admins (reserved), users, workspaces, workspace_members, workspace_permission_overrides, workspace_invitations, boards, board_members, board_permission_overrides, board_invitations.
2. **Kanban Core** — lists, cards, card_assignees, labels, card_labels, checklists, checklist_items, comments, attachments.
3. **Audit, Realtime, Notification** — activity_logs, realtime_outbox, notifications, notification_reads, telegram_notification_configs, telegram_notification_logs.
4. **Idempotency & Job Control** — idempotency_keys, cron_job_runs, backup_runs, backup_run_attempts, backup_items, purge_runs, purge_run_attempts.
5. **Analytics / Search Foundation** — analytics_snapshots, search_index_queue.

Semua tabel mengikuti konvensi di `.kiro/steering/database-conventions.md`:

- `id TEXT PRIMARY KEY` berisi UUID (frontend untuk entitas user, Worker untuk entitas sistem).
- Timestamp `INTEGER` unix millis.
- Soft delete via `deleted_at IS NOT NULL`.
- Archive vs delete dipisah (`archived_at` vs `deleted_at`).
- `server_revision INTEGER NOT NULL DEFAULT 1` untuk entitas yang bisa dimutasi concurrent.
- Enum kolom = `TEXT` + `CHECK`.
- Foreign key `ON DELETE` dipilih konservatif (SET NULL / RESTRICT) untuk audit.
- Tidak ada trigger, tidak ada stored procedure.
- Partial unique index (`WHERE ...`) untuk business uniqueness.

## 2. Daftar Tabel

### Identity & Access

| Tabel | Tujuan utama |
| --- | --- |
| `master_accounts` | Email yang boleh membuat workspace (bukan super admin). |
| `platform_admins` | **Reserved** untuk role platform-wide future. Tidak digunakan runtime MVP. |
| `users` | Profil user Firebase-authenticated. |
| `workspaces` | Ruang kerja. |
| `workspace_members` | Relasi user ↔ workspace + role + access_scope. |
| `workspace_permission_overrides` | Override allow/deny workspace-level (mis. manager diberi `workspace.create_board`). |
| `workspace_invitations` | Undangan tingkat workspace. |
| `boards` | Papan di dalam workspace. |
| `board_members` | Relasi user ↔ board + role board-level + inline `permissions_json`. |
| `board_permission_overrides` | Override per-user per-board per permission. |
| `board_invitations` | Undangan tingkat papan. |

### Kanban Core

| Tabel | Tujuan utama |
| --- | --- |
| `lists` | Daftar/kolom Kanban. |
| `cards` | Kartu. |
| `card_assignees` | Many-to-many card ↔ user. |
| `labels` | Label per board. |
| `card_labels` | Relasi card ↔ label. |
| `checklists` | Checklist di dalam card. |
| `checklist_items` | Item checklist. |
| `comments` | Komentar pada card (`visibility_scope` mengatur audience). |
| `attachments` | Metadata file (binary di ImgBB/ImageKit). |

### Audit, Realtime, Notification

| Tabel | Tujuan utama |
| --- | --- |
| `activity_logs` | Audit trail seluruh mutation + category + `visibility_scope`. |
| `realtime_outbox` | Outbox event envelope sebelum dipublish ke Firebase RTDB. |
| `notifications` | Inbox notifikasi in-app per user. |
| `notification_reads` | Cursor read per user untuk notifikasi fan-out. |
| `telegram_notification_configs` | Konfigurasi chat_id + flag kirim per kategori (global atau per-workspace). Token **tidak** disimpan di D1. |
| `telegram_notification_logs` | Log pengiriman Telegram. |

### Idempotency & Job Control

| Tabel | Tujuan utama |
| --- | --- |
| `idempotency_keys` | Dedupe mutation via `mutation_id` + cache response. |
| `cron_job_runs` | Catatan eksekusi setiap cron job. |
| `backup_runs` | Satu baris per bulan target backup. Rollup status backup. |
| `backup_run_attempts` | Detail per attempt (dengan `day_index` + `attempt_number`). |
| `backup_items` | Detail per tabel yang dibackup per run. |
| `purge_runs` | Satu baris per bulan target purge. |
| `purge_run_attempts` | Detail per attempt purge. |

### Analytics / Search Foundation

| Tabel | Tujuan utama |
| --- | --- |
| `analytics_snapshots` | Pre-aggregated metrics (daily/weekly/monthly). |
| `search_index_queue` | Antrian re-index untuk search engine (runtime di luar Tahap 4). |

## 3. Relasi Antar Tabel

Highlights:

- `workspaces.created_by` → `users.id` (RESTRICT: user pembuat tidak boleh dihapus selama masih punya workspace).
- `workspace_members(workspace_id, user_id)` → composite unique untuk baris yang tidak `removed`.
- `boards.workspace_id` → `workspaces.id` (CASCADE: board ikut hilang kalau workspace hard-delete).
- `board_members(board_id, user_id)` → unique aktif; row dengan `status='removed'` tidak masuk constraint.
- `lists`, `cards`, `card_assignees`, `labels`, `card_labels`, `checklists`, `checklist_items`, `comments`, `attachments` semuanya CASCADE dari `boards` dan `cards` yang hard-delete.
- `activity_logs` dan `realtime_outbox` menggunakan `ON DELETE SET NULL` untuk `workspace_id`/`board_id` supaya audit tetap ada meski resource dihapus.
- `backup_run_attempts` / `purge_run_attempts` CASCADE dari parent.

## 4. Identity Model

- **`master_accounts`** — status `active`/`suspended`/`revoked`, partial unique index `email WHERE status='active'`.
- **`users`** — `firebase_uid` unique, `email` unique (lowercased).
- **`workspace_members`** — role enum 6 nilai, `access_scope` enum 2 nilai, CHECK constraint `limited_guest ⇒ assigned_boards_only`.
- **`platform_admins`** — tabel ada, **tidak** dipakai runtime MVP. Kolom `role` terbatas `platform_admin` / `platform_readonly`.

## 5. Workspace / Board Permission Model

- **`workspace_permission_overrides`** memungkinkan grant `workspace.create_board` pada manager spesifik tanpa promote ke admin. Partial unique `(workspace_id, user_id, permission_key) WHERE revoked_at IS NULL`.
- **`board_permission_overrides`** setara di level board.
- **`board_members.permissions_json`** untuk inline allow/deny per user per board (dipakai saat accept board invitation membawa permission dari pengundang).
- Prioritas evaluasi (dari menang ke kalah):
  1. `board_permission_overrides.effect='deny'`.
  2. `board_permission_overrides.effect='allow'`.
  3. `board_members.permissions_json` deny.
  4. `board_members.permissions_json` allow.
  5. `workspace_permission_overrides.effect='deny'`.
  6. `workspace_permission_overrides.effect='allow'`.
  7. Role board default.
  8. Role workspace default (dipetakan ke board role virtual jika `access_scope='full_workspace'`).
  9. Deny (fallback).

## 6. Invitation Model

- **`workspace_invitations`** dan **`board_invitations`** menyimpan `token_hash` (SHA-256 dari raw token). Raw token hanya ada di frontend sekali saat create.
- Partial unique index `(workspace_id|board_id, email) WHERE status='pending'` mencegah duplikat pending.
- `status` dikelola via cron (`mark_expired_invitations`) + on-demand saat accept (`now() >= expires_at` = expired).
- Board invitations boleh bawa `permissions_json` awal yang disalin ke `board_members` saat accept.

## 7. Kanban Model

- `lists.position` dan `cards.position` berupa `TEXT` dengan **fractional indexing** (LexoRank-style). Alasan pilihan TEXT vs REAL ada di komentar file migration: TEXT tahan presisi jangka panjang, sementara REAL rentan floating-point drift setelah banyak reorder.
- `cards.status` (`active` / `completed` / `archived` / `deleted`) terpisah dari `archived_at` / `deleted_at` supaya query `WHERE status='active'` bisa langsung pakai index tanpa `NULL` check bersarang.
- `cards.priority` nullable, CHECK membatasi nilai ke 4 level.
- Soft delete konsisten di seluruh entitas kanban.

## 8. Activity Log Model

- Kolom `visibility_scope` ∈ `internal`, `workspace_members`, `board_members`, `external_visible`, `system_only`.
- `external_client` hanya boleh membaca baris dengan `visibility_scope IN ('external_visible')` yang terkait resource yang dia punya akses.
- Kolom `category` memudahkan filter UI (misal hanya "permissions" atau "deletions").
- `retention_month` + `backup_status` (`not_yet` / `backed_up` / `purged`) memungkinkan backup/purge lifecycle.
- Catatan khusus: `before_json`, `after_json`, `metadata_json` **tidak boleh** berisi secret, token, atau private key.

## 9. Realtime Outbox Model

- `event_id` unique secara global.
- `mutation_id` dipakai frontend untuk dedupe event yang dia buat sendiri.
- `status`: `pending` → `published` (sukses) / `failed` (retry) / `skipped` (batal).
- Retry publisher: tidak lebih dari 10 attempts per row; setelah itu `status='failed'` dan logged.
- Retention mengikuti lifecycle bulanan.

## 10. Backup / Purge Lifecycle Model

### Aliran per bulan

```
1. Cron `monthly_backup` jalan tanggal 1 UTC pukul 18:00.
2. Worker menghitung target_month = oldest month outside retention window
   (gunakan lifecycle.getTargetBackupMonth()).
3. INSERT backup_runs(target_month, status='pending', day_index=1, ...).
4. Worker ambil row eligible (retention_month <= target_month) dari:
   - activity_logs
   - realtime_outbox (status IN ('published','skipped'))
   - notifications
   - telegram_notification_logs
   - analytics_snapshots
5. Pack payload → POST ke GAS Web App (lihat kontrak di docs/tahap-4-backup-gas-telegram-contract.md).
6. Tulis backup_run_attempts + backup_items per tabel.
7. Jika sukses:
   - backup_runs.status = 'success'
   - Update backed rows: UPDATE <table> SET backup_status='backed_up'
     WHERE retention_month <= target_month AND backup_status='not_yet'.
   - Kirim telegram_notification_logs (backup.success).
8. Jika gagal:
   - attempts_today += 1, total_attempts += 1.
   - Jika attempts_today < max_attempts_per_day (default 3), retry di hari yang sama.
   - Jika attempts_today == max, status='failed_for_day'; cron daily retry lanjut besok.
   - Kalau day_index > max_retry_days (5), status='failed_final', kirim telegram.failed_final.
9. Purge HANYA jalan setelah status='success' AND backup_verified=1.
10. Cron `purge_after_backup` membaca backup_runs WHERE status='success'
    AND tidak ada purge_runs(target_month=? AND status='success').
11. INSERT purge_runs, jalankan batch delete per tabel eligible.
12. Setelah sukses, UPDATE <table> SET backup_status='purged', purged_at=...
    lalu DELETE rows where backup_status='purged' AND retention_month <= target_month.
    (Atau langsung DELETE — jejak terakhir ada di Google Sheets.)
```

### Konfigurasi retention

- `DATA_RETENTION_MODE="safe_current_state"` (default & satu-satunya mode di MVP).
- `RETENTION_MONTHS="3"` — 3 bulan kalender terakhir disimpan penuh.
- `BACKUP_MAX_ATTEMPTS_PER_DAY="3"`, `BACKUP_MAX_RETRY_DAYS="5"`.
- `PURGE_MAX_ATTEMPTS_PER_DAY="3"`, `PURGE_MAX_RETRY_DAYS="5"`.

## 11. Telegram Notification Model

- `telegram_notification_configs`:
  - `config_scope='global'` → satu baris per chat_id; notifikasi sistem mendaftar ke sini.
  - `config_scope='workspace'` → notifikasi per-workspace (mis. admin workspace ingin sendiri notifikasi backup).
- `telegram_notification_logs` menyimpan riwayat pesan, status (`pending`/`sent`/`failed`/`skipped`), `last_error`.
- **Bot token tidak pernah di D1.** Worker pakai `TELEGRAM_BOT_TOKEN` dari secret. D1 hanya berisi `chat_id`.
- `TELEGRAM_MESSAGE_TYPES` (lihat `packages/shared/src/types/notification.ts`) adalah kumpulan 15 pesan yang direncanakan.

## 12. Retention 3 Bulan

Contoh (sekarang = 9 Mei 2026):

- Window aktif: `{2026-05, 2026-04, 2026-03}`.
- Target backup berikutnya: `2026-02`.
- Setelah backup `2026-02` sukses, baris `backup_status='not_yet' AND retention_month <= '2026-02'` dari tabel retained boleh `backed_up` lalu `purged`.

## 13. Data yang Boleh Dipurge Setelah Backup

Tabel eligible:

- `activity_logs`
- `realtime_outbox` (status `published` atau `skipped`)
- `notifications`
- `telegram_notification_logs`
- `analytics_snapshots`
- `invitations` (workspace + board) yang `expired`/`revoked`/`accepted` dan `updated_at` > retention window (kandidat purge via query custom di Tahap 15).
- `attachments` yang `deleted_at` > 30 hari (dengan tambahan penghapusan binary di provider).
- `cards` yang `deleted_at` > 30 hari.
- `boards` yang `deleted_at` > 90 hari.
- `comments` pada card/board yang sudah hard-deleted.

## 14. Data yang Tidak Boleh Dipurge

Data **current-state** tidak pernah dihapus berdasarkan umur saja:

- `users` aktif.
- `master_accounts` aktif.
- `workspaces` aktif.
- `workspace_members` aktif.
- `workspace_permission_overrides` aktif (`revoked_at IS NULL`).
- `boards` aktif.
- `board_members` aktif.
- `board_permission_overrides` aktif.
- `lists` aktif.
- `cards` aktif (status `active` / `completed` yang belum deleted).
- `labels`, `card_labels`, `card_assignees` aktif.
- `checklists`, `checklist_items` aktif.
- `attachments` aktif pada card aktif.
- `invitations` aktif/pending yang belum expired.

## 15. Google Apps Script Backup Contract

Detail kontrak lengkap ada di `docs/tahap-4-backup-gas-telegram-contract.md`. Ringkas:

- Worker POST ke `GAS_BACKUP_WEBAPP_URL` dengan `Content-Type: application/json`.
- Body menyertakan `secret` yang harus cocok dengan `GAS_BACKUP_SHARED_SECRET`.
- GAS menulis ke Google Sheets dan mengembalikan `{ ok, spreadsheet_id, spreadsheet_url, sheets[] }`.
- Jika GAS gagal, respons `{ ok: false, error, message }`.

## 16. Retry Policy (Backup & Purge)

- 3 attempts per hari (`BACKUP_MAX_ATTEMPTS_PER_DAY=3`).
- Ulang harian hingga hari ke-5 (`BACKUP_MAX_RETRY_DAYS=5`).
- Hari ke-5 masih gagal → `failed_final`, kirim Telegram.
- Purge punya kebijakan serupa (3 × 5).
- Purge **hanya** berjalan jika `backup_runs.status='success'` dan `backup_verified=1`.

## 17. Index Strategy

Index utama (lengkap di migration):

- Identity: `users(firebase_uid)`, `users(email)`, `master_accounts(email, status)`.
- Workspace: `workspaces(created_by)`, `workspace_members(workspace_id, user_id)` active, `workspace_members(user_id, status)`, `workspace_permission_overrides(workspace_id, user_id, permission_key) WHERE revoked_at IS NULL`.
- Invitation: `workspace_invitations(workspace_id, email) WHERE pending`, `workspace_invitations(token_hash) unique`, board analog.
- Board: `boards(workspace_id, archived_at, deleted_at)`, `board_members(board_id, user_id)` active, override lookup.
- Kanban: `lists(board_id, position)`, `cards(list_id, position)`, `cards(board_id, status)`, `cards(workspace_id, created_at)`, `cards(workspace_id, archived_at, deleted_at)`, `cards(due_at, status)`.
- Activity: `activity_logs(workspace_id, created_at)`, `activity_logs(board_id, created_at)`, `activity_logs(entity_type, entity_id)`, `activity_logs(actor_id, created_at)`, `activity_logs(retention_month, backup_status)`.
- Realtime: `realtime_outbox(event_id) unique`, `realtime_outbox(status, created_at)`, `realtime_outbox(workspace_id, created_at)`, `realtime_outbox(retention_month, backup_status)`.
- Backup/Purge: `backup_runs(target_month) unique WHERE NOT (failed_final|skipped)`, `backup_runs(status, created_at)`, `backup_run_attempts(backup_run_id, attempt_number)`, `backup_items(backup_run_id, table_name)`. Purge analog.
- Telegram: `telegram_notification_logs(related_type, related_id)`, `(status, created_at)`, `(retention_month, backup_status)`.

## 18. Unique Constraint Strategy

Partial unique index digunakan untuk membedakan "aktif vs historis":

- `ux_master_accounts_email_active` — cegah dua master aktif dengan email sama.
- `ux_workspace_members_active` — satu membership aktif per (workspace, user).
- `ux_board_members_active` — satu membership aktif per (board, user).
- `ux_workspace_overrides_active` — satu override aktif per (workspace, user, permission).
- `ux_board_overrides_active` — analog untuk board.
- `ux_workspace_invitations_pending_email` dan analog board — cegah duplikat pending.
- `ux_workspace_invitations_token` / `ux_board_invitations_token` — token hash unique global.
- `ux_idempotency_keys_mutation` — `mutation_id` unique.
- `ux_realtime_outbox_event` — `event_id` unique.
- `ux_backup_runs_target_active` — `target_month` unique saat status bukan `failed_final`/`skipped` (supaya bisa retry bulan yang sama setelah cleanup).
- `ux_purge_runs_target_active` — serupa.

## 19. Migration Strategy

- **Forward-only.** `0001_init.sql` tidak pernah diedit setelah apply ke D1 production.
- Perubahan selanjutnya: `0002_*.sql`, `0003_*.sql`, dst.
- Apply lokal: `wrangler d1 migrations apply new_trello_db --local`.
- Apply production: `wrangler d1 migrations apply new_trello_db --remote` (setelah review).
- Seed master account akan dibuat terpisah di Tahap 5 (bisa lewat `scripts/seed-master-accounts.ts` atau `wrangler d1 execute`).

## 20. Risiko dan Keputusan yang Ditunda

1. **D1 tidak punya transaction penuh.** `db.batch([...])` menjamin atomic untuk statement-statement yang dikirim bersamaan. Jika Worker butuh membaca → memutuskan → menulis, kita pakai optimistic concurrency via `server_revision`. Dokumentasi retry/reconcile ada di `.kiro/steering/optimistic-ui.md`.
2. **`NOT NULL` untuk FK ke `users`**: beberapa FK pakai `ON DELETE SET NULL`. Jika kolom `NOT NULL`, delete user akan gagal (RESTRICT efektif). Saya campur: `created_by` untuk `workspaces`/`boards`/`lists`/`cards` bersifat `NOT NULL` dan `ON DELETE RESTRICT` — user pencipta tidak bisa dihapus selama masih punya record. Strategi aman untuk audit.
3. **Partial index SQLite**: D1 berjalan di atas SQLite v3.35+ yang mendukung partial indexes. Sudah diuji saat validasi migration.
4. **`ON DELETE CASCADE` pada `workspace_members`/`board_members`**: bila user dihapus, membership-nya ikut terhapus. Audit trail dipertahankan karena `activity_logs.actor_id` pakai `SET NULL`.
5. **`platform_admins` tabel kosong di MVP.** Keputusan untuk menghidupkannya membutuhkan migration baru yang menambah permission keys dan middleware.
6. **Strict retention mode (`strict_three_months`)**: tidak diimplementasikan. Mode ini akan menghapus current-state berdasarkan umur dan dianggap **berbahaya**. Jika kelak dibutuhkan, dokumen terpisah dibuat dan review keamanan wajib.
7. **Google Apps Script URL audit**: Worker menyimpan `SHA-256(GAS_BACKUP_WEBAPP_URL)` di `backup_runs.gas_webapp_url_hash`, **bukan** URL asli. URL asli hanya ada di Worker secret.
8. **Telegram token di `telegram_notification_configs`**: tidak disimpan. Jika admin ingin setup per-workspace dengan bot berbeda, implementasinya di Tahap 15 akan memperkenalkan `telegram_bot_secrets` di Worker Secret (bukan D1) dengan mapping by `bot_name`.
9. **Checksum backup**: saat ini hanya flag text, Worker bisa pakai SHA-256 dari JSON yang dikirim untuk validasi one-way. Tahap 15 akan menetapkan format final.
10. **Search engine**: `search_index_queue` menunggu implementasi search; pilihan engine (SQLite FTS5, Typesense, Meilisearch) belum diputuskan dan ada di luar scope Tahap 4.
