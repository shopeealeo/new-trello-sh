---
inclusion: always
---

# Steering: Activity Log & Audit Trail

## Aturan Non-Negotiable

1. **Setiap mutation wajib menulis entry ke `activity_logs`.** Tidak ada pengecualian.
2. **Activity log dibuat dalam operasi database yang SAMA** dengan mutation (satu `db.batch([...])`), bukan "best-effort" setelah mutation.
3. **Jika insert activity log gagal, seluruh mutation rollback.**
4. **Log tidak pernah dihapus oleh user.** Hanya cron purge yang arsipkan log > 12 bulan ke Google Sheets.
5. **User-facing summary harus Bahasa Indonesia.** Format raw bisa disimpan Inggris di DB, tapi render ke UI dalam Bahasa Indonesia.

## Struktur Tabel (Draft untuk Tahap 4)

```sql
CREATE TABLE activity_logs (
  id TEXT NOT NULL PRIMARY KEY,
  workspace_id TEXT,                    -- nullable untuk event platform-level
  board_id TEXT,                        -- nullable untuk event workspace-level
  actor_id TEXT,                        -- user_id pelaku, nullable untuk event system
  actor_name TEXT,                      -- snapshot nama saat event (jaga-jaga user hapus akun)
  action TEXT NOT NULL,                 -- enum action (lihat di bawah)
  entity_type TEXT NOT NULL,            -- workspace | board | list | card | member | invitation | permission | attachment | system
  entity_id TEXT NOT NULL,              -- id resource
  mutation_id TEXT,                     -- mutation_id dari frontend (untuk dedupe di realtime)
  before_json TEXT,                     -- JSON snapshot sebelum (max 64KB)
  after_json TEXT,                      -- JSON snapshot sesudah (max 64KB)
  payload_json TEXT,                    -- detail tambahan opsional
  deep_link_uri TEXT,                   -- URI relatif untuk navigasi UI
  ip_address TEXT,                      -- dari CF-Connecting-IP
  user_agent TEXT,                      -- dari header
  server_revision INTEGER,              -- revision resource setelah mutation
  created_at INTEGER NOT NULL,          -- unix millis
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
  FOREIGN KEY (board_id) REFERENCES boards(id),
  FOREIGN KEY (actor_id) REFERENCES users(id)
);

CREATE INDEX idx_activity_logs_workspace_created ON activity_logs(workspace_id, created_at DESC);
CREATE INDEX idx_activity_logs_board_created ON activity_logs(board_id, created_at DESC);
CREATE INDEX idx_activity_logs_actor_created ON activity_logs(actor_id, created_at DESC);
CREATE INDEX idx_activity_logs_entity ON activity_logs(entity_type, entity_id);
```

## Kategori Action

Naming: `{entity}.{verb}` — entity dan verb dalam Bahasa Inggris untuk developer, tapi renderer UI akan menerjemahkannya.

### Workspace
- `workspace.created`
- `workspace.updated`
- `workspace.archived`
- `workspace.restored`
- `workspace.deleted`

### Workspace Member
- `workspace.member.added`
- `workspace.member.role_changed`
- `workspace.member.access_scope_changed`
- `workspace.member.removed`

### Invitation
- `invitation.sent`
- `invitation.accepted`
- `invitation.revoked`
- `invitation.expired`

### Board
- `board.created`
- `board.updated`
- `board.archived`
- `board.restored`
- `board.deleted`

### Board Member / Permission
- `board.member.added`
- `board.member.role_changed`
- `board.member.removed`
- `board.permission.overridden` (grant atau deny)
- `board.permission.override_removed`

### List
- `list.created`
- `list.updated`
- `list.moved`
- `list.archived`
- `list.restored`
- `list.deleted`

### Card
- `card.created`
- `card.updated`
- `card.moved`
- `card.archived`
- `card.restored`
- `card.deleted`
- `card.assignee.added`
- `card.assignee.removed`
- `card.label.added`
- `card.label.removed`
- `card.due_date.set`
- `card.due_date.cleared`
- `card.commented`
- `card.comment.updated`
- `card.comment.deleted`
- `card.attachment.uploaded`
- `card.attachment.deleted`

### System
- `system.backup.started`
- `system.backup.completed`
- `system.backup.failed`
- `system.purge.started`
- `system.purge.completed`
- `system.purge.failed`
- `system.master.added`
- `system.master.removed`

## Aturan Mandatori untuk Setiap Action

Setiap mutation **wajib** memiliki entry activity log minimal dengan:

| Field | Wajib? | Keterangan |
| --- | --- | --- |
| `id` | Wajib | UUID (Worker generate). |
| `action` | Wajib | Dari daftar di atas. |
| `entity_type` | Wajib | |
| `entity_id` | Wajib | |
| `actor_id` | Wajib (kecuali system) | |
| `actor_name` | Wajib | Snapshot, jangan join saat render. |
| `workspace_id` | Wajib bila relevan | |
| `board_id` | Wajib bila relevan | |
| `created_at` | Wajib | |
| `before_json` | Wajib untuk update/delete/move | JSON kolom penting sebelum mutation. |
| `after_json` | Wajib untuk create/update/move | JSON kolom penting sesudah. |
| `mutation_id` | Wajib bila datang dari frontend mutation | Untuk dedupe realtime. |
| `deep_link_uri` | Wajib | Lihat aturan deep link di bawah. |
| `server_revision` | Wajib bila entitas support revision | |

## Deep Link URI

Setiap activity log entry harus punya URI relatif agar UI bisa navigasi ke resource terkait.

Format: `/w/{workspace_id}/b/{board_id}?focus={entity_type}:{entity_id}`

Contoh:
- `/w/ws-uuid/b/board-uuid?focus=card:card-uuid`
- `/w/ws-uuid/b/board-uuid?focus=list:list-uuid`
- `/w/ws-uuid/settings/members?focus=member:user-uuid`
- `/w/ws-uuid?focus=invitation:inv-uuid`

Frontend menggunakan URI ini untuk men-scroll ke resource dan highlight sesaat.

## User-Facing Summary (Bahasa Indonesia)

Activity log ditampilkan ke user dengan string Bahasa Indonesia. Renderer bertugas menerjemahkan `action` + payload ke kalimat natural.

### Contoh render

| Action | Payload | Render Bahasa Indonesia |
| --- | --- | --- |
| `card.created` | `{title: "Desain landing"}` | **Andi** membuat kartu *Desain landing* di daftar **Ide**. |
| `card.moved` | `{from_list: "Ide", to_list: "Sedang Dikerjakan"}` | **Andi** memindahkan kartu *Desain landing* dari **Ide** ke **Sedang Dikerjakan**. |
| `card.archived` | — | **Budi** mengarsipkan kartu *Desain landing*. |
| `card.deleted` | — | **Citra** menghapus kartu *Desain landing*. |
| `card.assignee.added` | `{assignee: "Dedi"}` | **Eka** menugaskan **Dedi** ke kartu *Desain landing*. |
| `card.comment.created` | `{excerpt: "Mohon revisi warna"}` | **Fani** mengomentari kartu *Desain landing*: "Mohon revisi warna". |
| `list.created` | `{name: "Backlog"}` | **Andi** membuat daftar **Backlog**. |
| `list.moved` | — | **Andi** memindahkan urutan daftar **Backlog**. |
| `board.created` | `{name: "Proyek Rebrand"}` | **Andi** membuat papan **Proyek Rebrand**. |
| `workspace.member.added` | `{email: "b@x.com", role: "member"}` | **Admin** menambahkan **b@x.com** sebagai **Anggota**. |
| `invitation.sent` | `{email: "c@x.com", scope: "board"}` | **Admin** mengirim undangan ke **c@x.com** untuk papan ini. |
| `invitation.accepted` | `{email: "c@x.com"}` | **c@x.com** menerima undangan. |
| `board.permission.overridden` | `{target_user, permission, action}` | **Admin** memberi izin **Mengedit kartu** kepada **Dedi** di papan ini. |
| `board.permission.override_removed` | | **Admin** mengembalikan izin default untuk **Dedi** di papan ini. |
| `card.attachment.uploaded` | `{filename: "mockup.png", provider: "imgbb"}` | **Fani** mengunggah lampiran **mockup.png** ke kartu *Desain landing*. |
| `system.backup.completed` | `{rows: 123, duration_ms: 4500}` | Pencadangan selesai: 123 baris diekspor dalam 4,5 detik. |

Renderer disimpan di `apps/web/src/lib/i18n/activity.ts` (atau setara) sebagai map `action → function(payload, actor, resource) → string`.

## Yang Wajib Dicatat Secara Eksplisit

- **Permission changes** (role change, override add/remove): wajib `action = 'board.permission.overridden'` atau `workspace.member.role_changed` dengan before/after role/permission.
- **Invitations**: sent, accepted, revoked, expired semua punya entry.
- **Delete**: sebelum delete (soft atau hard), insert log dengan `before_json` berisi snapshot data yang dihapus.
- **Move**: `before_json` harus berisi `{list_id, position}` lama; `after_json` berisi yang baru.
- **Edit**: `before_json` dan `after_json` berisi nilai kolom yang berubah saja (tidak semua kolom), untuk hemat ukuran.
- **Upload attachment**: catat filename, size, mime, provider, url public (tapi jangan simpan API key atau URL signed).

## Endpoint API Activity Log (untuk Tahap 13)

- `GET /boards/:id/activity` — activity log board, paginated, sort by `created_at DESC`.
- `GET /workspaces/:id/activity` — activity log workspace (filter by board jika perlu).
- `GET /cards/:id/activity` — activity terkait card spesifik.
- Filter opsional: `actor_id`, `action`, `entity_type`, date range.
- Permission: `board.view_activity` untuk board-level, workspace admin+ untuk workspace-level.

## Pengingat Keamanan

- `before_json` dan `after_json` **jangan** berisi secret, password, token, atau API key.
- `ip_address` dan `user_agent` hanya untuk forensics admin; tidak ditampilkan ke user biasa.
- Activity log read dibatasi oleh permission yang sama dengan resource-nya.
- Untuk membersihkan PII yang diminta user (right to be forgotten): ganti `actor_name` jadi `[pengguna dihapus]`, kosongkan `ip_address` dan `user_agent`. Isi activity lain tetap ada untuk audit.
