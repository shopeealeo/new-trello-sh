---
inclusion: always
---

# Steering: Konvensi Database (Cloudflare D1)

## Prinsip

1. **D1 adalah source of truth.** Tidak ada database lain yang menyimpan state kritis.
2. **Relational schema yang kuat.** Foreign key dengan constraint, bukan referensi longgar.
3. **Prepared statements selalu.** Tidak pernah interpolasi string ke SQL.
4. **UUID dari frontend** untuk semua INSERT agar idempotent dengan optimistic UI.
5. **Migration SQL satu arah.** Setiap perubahan schema = migration baru, bukan edit migration lama.

## Konvensi Primary Key

- Tipe kolom: `TEXT NOT NULL PRIMARY KEY`.
- Berisi **UUID v4** yang digenerate oleh **frontend** menggunakan `crypto.randomUUID()`.
- Worker **tidak** mengenerate PK; Worker hanya memvalidasi format UUID dan bahwa tidak ada duplikat.
- Untuk tabel yang disentuh hanya oleh Worker (misal `activity_logs`, `realtime_outbox`, `backup_runs`), Worker yang generate UUID.

```sql
CREATE TABLE example (
  id TEXT NOT NULL PRIMARY KEY,
  ...
);
```

## Konvensi Timestamp

Semua kolom timestamp bertipe **`INTEGER NOT NULL`** berisi **unix millis** (hasil `Date.now()`).

Alasan: D1/SQLite tidak punya tipe timestamp native yang ergonomis; integer millis simpel, mudah di-query, dan konsisten dengan JavaScript.

Kolom timestamp standar yang muncul di hampir semua tabel:

| Kolom | Wajib? | Catatan |
| --- | --- | --- |
| `created_at` | Wajib | Set sekali saat insert. |
| `updated_at` | Wajib | Di-update setiap mutation. |
| `deleted_at` | Opsional (untuk tabel yang support soft delete) | `NULL` = aktif, non-null = soft-deleted. |
| `archived_at` | Opsional (board, list, card) | `NULL` = belum diarsip. |

## Server Revision (Optimistic Concurrency)

Tabel yang bisa dimutasi concurrent (terutama `boards`, `lists`, `cards`, `workspaces`) **wajib** memiliki:

```sql
server_revision INTEGER NOT NULL DEFAULT 1
```

Aturan:
- Setiap UPDATE menaikkan `server_revision` dengan `server_revision = server_revision + 1`.
- Frontend mengirim `expected_revision` di body mutation.
- Jika `expected_revision != current server_revision` → konflik, Worker menolak dengan `409 Conflict` dan payload `current_state` agar frontend bisa reconcile.
- Realtime envelope menyertakan `server_revision` agar client bisa mengurutkan event.

## Soft Delete

Entitas yang boleh soft-delete: `workspaces`, `boards`, `lists`, `cards`, `card_comments`, `attachments`, `workspace_members`, `board_members`.

- Soft delete = `UPDATE ... SET deleted_at = ?, updated_at = ?, server_revision = server_revision + 1 WHERE id = ?`.
- Query read **selalu** include `WHERE deleted_at IS NULL` (kecuali endpoint restore / admin audit).
- Purge cron akan hard-delete setelah retention policy terpenuhi (lihat `tahap-tahap.md` Tahap 15).

## Archive Fields

Untuk boards/lists/cards, selain soft delete, ada konsep **archive** (user-facing: dipindah ke arsip, bisa dipulihkan):

```sql
archived_at INTEGER,      -- NULL = aktif, non-null = di arsip
archived_by TEXT          -- user_id yang arsipkan
```

Perbedaan soft delete vs archive:
- **Archive**: user-facing, ditampilkan di menu "Arsip", bisa di-restore tanpa efek samping.
- **Soft delete**: tindakan destruktif, tidak muncul di UI normal, menunggu purge.

## Kolom Audit: created_by / updated_by

Setiap tabel business wajib punya:

```sql
created_by TEXT NOT NULL REFERENCES users(id),
updated_by TEXT REFERENCES users(id),
```

- `created_by` di-set saat insert.
- `updated_by` di-set setiap mutation.
- Nilai berasal dari `user_context.user_id` di Worker, bukan dari request body.

## Fractional Indexing untuk Reorder

Untuk `lists.position` dan `cards.position`, gunakan **fractional indexing** (string LexoRank-style) agar reorder satu item tidak memicu bulk update.

- Tipe kolom: `TEXT NOT NULL`.
- Generate di frontend saat drag (antara neighbor sebelum dan sesudah).
- Library yang direkomendasikan: helper internal di `packages/shared/src/utils/fractionalIndex.ts` (implementasi sederhana ala LexoRank mid-string). Boleh dievaluasi `lexorank` npm package di Tahap 11.
- Index: `CREATE INDEX idx_cards_list_position ON cards(list_id, position) WHERE deleted_at IS NULL`.

## Konvensi Nama Tabel & Kolom

- Nama tabel: `snake_case`, plural (`workspaces`, `cards`, `activity_logs`).
- Nama kolom: `snake_case`.
- Foreign key kolom: `{entity}_id` (misal `workspace_id`, `board_id`, `user_id`).
- Boolean: `INTEGER` dengan `0` atau `1`, naming `is_*` atau `has_*` (misal `is_master`, `has_avatar`).
- Enum: `TEXT` dengan `CHECK` constraint.

Contoh:
```sql
role TEXT NOT NULL CHECK (role IN ('owner','admin','manager','member','viewer','limited_guest'))
```

## Konvensi Migration

Folder: `migrations/`.

Naming: `{4-digit-number}_{snake_case_desc}.sql`

- `0001_init.sql` — schema inti awal.
- `0002_add_invitations.sql` — contoh untuk tambah tabel.
- `0003_alter_cards_add_due_date.sql`

Aturan:
- **Satu migration satu perubahan logis.** Jangan campur 10 ALTER dalam satu file.
- **Migration hanya forward.** Tidak ada rollback SQL; rollback dilakukan via migration baru.
- **Migration tidak boleh di-edit** setelah merged ke main. Buat migration baru.
- Migration wajib idempotent bila mungkin (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
- Runner menggunakan `wrangler d1 migrations apply <DB_NAME>`.

Contoh header di file migration:
```sql
-- 0001_init.sql
-- Buat schema inti New Trello: users, workspaces, workspace_members, boards, dll.
-- Dibuat pada Tahap 4.
```

## Konvensi Index

Index wajib untuk:
- Semua foreign key.
- Kolom yang sering di-`WHERE` atau `ORDER BY`.
- Kolom `deleted_at`, `archived_at` (untuk partial index).

Naming: `idx_{table}_{cols}`.

```sql
CREATE INDEX idx_boards_workspace ON boards(workspace_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_cards_list_position ON cards(list_id, position) WHERE deleted_at IS NULL;
CREATE INDEX idx_activity_logs_workspace_created ON activity_logs(workspace_id, created_at DESC);
CREATE INDEX idx_invitations_email_status ON invitations(email, status);
```

## Prepared Statement Rule

**Semua** query Worker ke D1 **wajib** menggunakan `db.prepare(...).bind(...)`.

```ts
// ✓ BENAR
const card = await db
  .prepare('SELECT * FROM cards WHERE id = ? AND deleted_at IS NULL')
  .bind(cardId)
  .first();

// ✗ SALAH — interpolasi string, vulnerable SQL injection
const card = await db
  .prepare(`SELECT * FROM cards WHERE id = '${cardId}'`)
  .first();
```

Tidak ada pengecualian. Tidak ada template literal, tidak ada `${}`, tidak ada string concat ke SQL. Bahkan untuk integer dan boolean, selalu `bind`.

## Transaction Pattern

D1 mendukung `db.batch([...])` untuk eksekusi atomic.

Setiap mutation harus ter-wrap dalam satu batch yang berisi:
1. Statement mutation utama (insert/update/delete).
2. Insert `activity_logs`.
3. Insert `realtime_outbox`.

```ts
await db.batch([
  db.prepare('UPDATE cards SET list_id = ?, position = ?, server_revision = server_revision + 1, updated_at = ?, updated_by = ? WHERE id = ? AND server_revision = ?')
    .bind(toListId, newPosition, now, userId, cardId, expectedRevision),
  db.prepare('INSERT INTO activity_logs (...) VALUES (...)').bind(...),
  db.prepare('INSERT INTO realtime_outbox (...) VALUES (...)').bind(...),
]);
```

Jika salah satu statement gagal, seluruh batch rollback.

## Rencana Tabel D1 (Draft untuk Tahap 4)

Daftar tabel yang akan dibuat. Schema detail akan ditulis di `migrations/0001_init.sql` pada Tahap 4.

| Tabel | Tujuan |
| --- | --- |
| `master_accounts` | Daftar email yang boleh membuat workspace. |
| `users` | Profil user (uid dari Firebase, email, display_name, photo_url). |
| `workspaces` | Workspace top-level. |
| `workspace_members` | Relasi user ↔ workspace + role + access_scope. |
| `boards` | Board di dalam workspace. |
| `board_members` | Relasi user ↔ board + role board-level. |
| `board_permission_overrides` | Override permission per user per board. |
| `invitations` | Workspace-level atau board-level invitations. |
| `lists` | Kolom Kanban dalam board. |
| `cards` | Kartu dalam list. |
| `card_assignees` | Many-to-many card ↔ user. |
| `labels` | Label per board. |
| `card_labels` | Many-to-many card ↔ label. |
| `card_comments` | Komentar kartu. |
| `attachments` | Metadata file (url, provider, size, mime). |
| `activity_logs` | Audit trail. |
| `realtime_outbox` | Antrian event sebelum publish ke RTDB. |
| `backup_runs` | Metadata eksekusi cron backup. |
| `purge_runs` | Metadata eksekusi cron purge. |

## Aturan Tambahan

1. **Jangan `SELECT *` di kode production** (boleh untuk debug). Sebut kolom eksplisit.
2. **Jangan query `COUNT(*)` di hot path** tanpa index yang sesuai.
3. **Batasi row size**: kolom `payload_json`, `before_json`, `after_json` di activity_logs dibatasi maksimal 64 KB per row. Payload lebih besar → simpan referensi eksternal.
4. **Naming cascade**: `ON DELETE CASCADE` hanya untuk relasi owned-by (misal `card_labels` cascade saat `cards` dihapus). Untuk relasi referensial (misal `created_by` → `users`), gunakan `ON DELETE SET NULL` atau jangan cascade.
5. **Jangan tambah trigger SQL.** Logic di Worker, bukan di database.
6. **Jangan tambah stored procedure.** D1 tidak support dan arsitektur kita menghindarinya.
