## Spec Tahap 8 — Board API, Board-Scoped Invitation, Board Members, dan Board Permission Overrides

> Tahap 8 membangun API mutation board-level New Trello: board CRUD, board-scoped invitation, board member management, dan per-permission override. Pola idempotency, activity log, dan realtime outbox mengikuti Tahap 7.

---

## 1. Ringkasan Tahap 8

Yang dibangun:

- **Routes** (`apps/worker/src/routes/`):
  - `boards.ts` → `GET/POST /workspaces/:id/boards` + `GET/PATCH /boards/:id` + `POST /boards/:id/archive|restore` + `DELETE /boards/:id`.
  - `board-invitations.ts` → `GET/POST/revoke` + standalone `POST /invitations/board/:id/accept`.
  - `board-members.ts` → `GET list`, `PATCH`, `DELETE`.
  - `board-permissions.ts` → `GET`, `PUT`, `DELETE` per permission key.
- **Services** (`apps/worker/src/boards/`):
  - `board-service.ts`, `board-invitation-service.ts`, `board-member-service.ts`, `board-permission-service.ts`.
  - `board-slug.ts`, `board-idempotency.ts` (re-export helper Tahap 7).
- **Validators** (`@new-trello/shared`): 11 validator baru + `isBoardApplicablePermission`.
- **Tests**: 168 total (71 baru Tahap 8).

Belum dibangun: list, card, drag-drop, UI, media runtime.

## 2. API Route Map

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/workspaces/:workspaceId/boards` | `workspace.view` |
| POST | `/workspaces/:workspaceId/boards` | **`workspace.create_board`** |
| GET | `/boards/:boardId` | `board.view` |
| PATCH | `/boards/:boardId` | `board.update` |
| POST | `/boards/:boardId/archive` | `board.archive` |
| POST | `/boards/:boardId/restore` | `board.restore` |
| DELETE | `/boards/:boardId` | `board.delete` |
| GET | `/boards/:boardId/invitations` | `board.invite_member` |
| POST | `/boards/:boardId/invitations` | `board.invite_member` |
| POST | `/boards/:boardId/invitations/:invId/revoke` | `board.invite_member` |
| POST | `/invitations/board/:invId/accept` | email match |
| GET | `/boards/:boardId/members` | `board.view` |
| PATCH | `/boards/:boardId/members/:userId` | `board.manage_roles` |
| DELETE | `/boards/:boardId/members/:userId` | `board.manage_roles` |
| GET | `/boards/:boardId/permissions/:userId` | `board.manage_roles` |
| PUT | `/boards/:boardId/permissions/:userId/:permissionKey` | `board.manage_roles` |
| DELETE | `/boards/:boardId/permissions/:userId/:permissionKey` | `board.manage_roles` |

## 3. Board Creation Rule

Berbeda dengan `POST /workspaces` (master-only policy), `POST /workspaces/:id/boards` memakai `requirePermission('workspace.create_board', { workspace_id })` karena workspace target sudah ada dan permission engine bisa evaluasi matrix role × override.

- Default: owner/admin allow, member/viewer/limited_guest deny.
- Manager default deny; bisa di-grant via `workspace_permission_overrides(workspace.create_board, effect='allow')`.
- Creator otomatis jadi `board_admin` di `board_members` dengan status `active`.
- Slug unique per workspace via `ensureUniqueBoardSlug`.
- Position diambil dari last-board-position + suffix (MVP); fractional index proper dipasang Tahap 11.

## 4. Mengapa `workspace.create_board`

Permission engine membutuhkan workspace context (owner shortcut, override evaluation, role matrix) yang sudah tersedia saat workspace sudah ada. Tidak ada alasan memaksa master-policy seperti di `POST /workspaces`: pembuat board boleh siapa pun yang dialokasikan permission itu.

## 5. Board Visibility Rules

`listBoardsForWorkspace` (SQL) menerapkan tiga kasus gabungan (mirror visibility-service + permission model):

- **A**: user punya `board_members` aktif → tampil.
- **B**: `workspace_members.access_scope='full_workspace'` + `role IN ('owner','admin')` → semua board non-deleted (termasuk `private`, `assigned_only`).
- **C**: `full_workspace` non-owner/admin → hanya `visibility='workspace'`.

`assigned_boards_only` (termasuk `limited_guest`) hanya case A. Master account tanpa `workspace_members` → 0 board (tidak bypass).

## 6. Board Update / Archive / Restore / Delete Rules

- Optimistic concurrency: `expected_revision` dicocokkan dengan `server_revision`. Mismatch → 409 *"Papan sudah diperbarui oleh pengguna lain."*
- Archive: `archived_at != NULL`, `deleted_at IS NULL`. Restore: clear archived_at.
- Delete: soft (`deleted_at != NULL`); tidak pernah hard DELETE di endpoint user. Purge cron nanti (Tahap 15).
- Semua lifecycle menulis `activity_logs` + `realtime_outbox` dalam D1 batch yang sama.

## 7. Board-Scoped Invitation Rules

- Role invite: `board_admin` | `manager` | `editor` | `commenter` | `viewer` | `external_client`.
- `permissions_json` opsional; validator menolak key yang tidak di `isPermissionKey` dan value selain `allow`/`deny`.
- Duplicate pending (`board_id`, `email`) → refresh existing row (role + permissions_json + expires_at + new token_hash + `server_revision++`). Tidak bikin row baru.
- Email sudah jadi `board_members` aktif → 409 *"User ini sudah menjadi anggota papan."*
- Token hash: `SHA-256(board:<boardId>:<email>:<rawToken>)`. Raw token tidak di-return.

## 8. Accept Board Invitation Flow

Endpoint `POST /invitations/board/:invId/accept`:

1. Verify Firebase token + idempotency guard.
2. Load invitation. 404 jika tidak ada.
3. Status check: `revoked`/`accepted` → 409. `expired` atau `expires_at <= now` → mark expired in-place → 409.
4. Email login harus match `invitation.email` (lowercased).
5. Board harus aktif (`deleted_at IS NULL`); jika tidak → 409 *"Papan tidak ditemukan atau sudah tidak aktif."*
6. Ensure `workspace_members`: kalau belum ada, INSERT `role='limited_guest'` + `access_scope='assigned_boards_only'` + activity log `workspace.member.added`.
7. Ensure `board_members` idempotent: INSERT jika belum ada, `role=invitation.role`, `permissions_json=invitation.permissions_json`.
8. UPDATE invitation → `accepted` + `accepted_by` + `accepted_at` + `server_revision++`.
9. Activity log `board.invitation.accepted` + (jika baru member) `board.member.added`. Realtime outbox `board_member/created`.
10. Response berisi invitation, board_membership, workspace_membership_created flag, workspace_id, message.

## 9. `limited_guest` Auto-Create Flow

Jika user yang accept board invitation belum pernah masuk workspace terkait, Worker auto-insert `workspace_members` dengan:

- `role='limited_guest'`
- `access_scope='assigned_boards_only'` (enforced oleh CHECK D1)
- `status='active'`

Ini memberi konteks workspace minimal tanpa mengakses board lain. Permission engine memastikan `limited_guest` tanpa `board_members` untuk board X → `DENIED_ASSIGNED_BOARDS_ONLY`.

## 10. Board Member Management

- `PATCH /boards/:id/members/:userId` mengubah role + `permissions_json`. `permissions_json` divalidasi via `isPermissionKey` + `allow|deny`.
- `DELETE /boards/:id/members/:userId` soft remove (`status='removed'`). Tidak pernah hard DELETE.
- `ensureBoardManagementRecoverable` adalah helper placeholder — workspace owner/admin dapat mengelola board lewat virtual board role (permission engine) bila semua `board_admin` hilang. Jadi tidak ada hard block di Tahap 8.
- Removed `limited_guest` **tidak** otomatis dihapus dari workspace_members di Tahap 8 (dokumentasi untuk Tahap 15 cleanup cron).

## 11. Board Permission Override Model

- Scope: hanya board-applicable keys (validasi via `isBoardApplicablePermission`):
  - Diterima: `board.*`, `list.*`, `card.*`, `comment.*`, `attachment.*`, `media.*`, `chat.*`.
  - Ditolak: `workspace.*`, `backup.*`, `purge.*`, `system.*`, dan key unknown.
- Storage: `board_permission_overrides(board_id, user_id, permission_key)` dengan partial unique filter `revoked_at IS NULL`.
- Upsert:
  - Jika existing + `revoked_at IS NULL` → update effect + reason.
  - Jika tidak ada → insert baru.
- Revoke: set `revoked_at` + `revoked_by`; tidak DELETE row, menjaga audit trail.
- Priority oleh permission engine: explicit deny > explicit allow > inline `board_members.permissions_json` > role matrix.

## 12. Idempotency Strategy

- Setiap mutation pakai `mutation_id` + `request_hash` via `beginIdempotentMutation`.
- Replay cached response jika hash sama.
- Conflict 409 *"Permintaan ini sudah pernah digunakan dengan isi berbeda."* jika hash beda.
- Helper dari Tahap 7 (`apps/worker/src/workspaces/workspace-idempotency.ts`) direuse via `boards/board-idempotency.ts` re-export.

## 13. Activity Log Strategy

Actions yang ditulis di Tahap 8:

- `board.created`, `board.updated`, `board.archived`, `board.restored`, `board.deleted`.
- `board.invitation.sent`, `board.invitation.revoked`, `board.invitation.accepted`.
- `board.member.added`, `board.member.role_changed`, `board.member.removed`.
- `board.permission.overridden`, `board.permission.override_removed`.

Semua Bahasa Indonesia summary (contoh: *"Pengguna membuat papan Proyek Rebrand."*). Deep link `/w/{workspace_id}/b/{board_id}` / `?members=1` / `?permissions={user_id}`.

## 14. Realtime Outbox Strategy

Entity types + actions:

- `board` + `created`/`updated`/`archived`/`restored`/`deleted`.
- `board_invitation` + `created`/`updated` (resend)/`deleted` (revoke).
- `board_member` + `created`/`updated`/`deleted`.
- `board_permission` + `updated`/`deleted`.

Envelope `schema_version=1`; publisher RTDB tetap Tahap 12.

## 15. Error Response Bahasa Indonesia

Setiap skenario punya pesan eksplisit. Kunci:

- Board tidak ditemukan / tidak ada akses.
- Board sudah diperbarui oleh pengguna lain.
- User sudah menjadi anggota papan.
- Undangan papan berhasil/tidak ditemukan/kedaluwarsa/dicabut.
- Email login tidak cocok.
- Izin tidak valid untuk konteks papan.
- Override izin berhasil dihapus.
- Papan berhasil diarsipkan / dipulihkan / dihapus.
- Anggota berhasil dihapus dari papan.

## 16. Tests

**168 total tests pass** (+71 Tahap 8):

- `board-routes-static.test.ts` (45 assertions): POST /workspaces/:id/boards pakai `workspace.create_board`; semua service board menulis activity log + outbox; idempotency terpasang di 4 route files; 16 frase Bahasa Indonesia; soft-delete only; no SQL string interpolation; invitation tidak membuka akses ke board lain; permission route validasi board-applicable key.
- `board-permission-matrix.test.ts` (12): owner/admin/manager/member/viewer/limited_guest terhadap `workspace.create_board`, board_admin/editor/external_client terhadap `board.invite_member`, visibility private/workspace/assigned_only, explicit deny override.
- `board-validators.test.ts` (18): 9 validator baru + `isBoardApplicablePermission` positive/negative.
- `board-slug.test.ts` (4): slug normalization + edge cases.

Typecheck clean, wrangler dry-run sukses.

## 17. Batasan Tahap 8

- **Tidak** ada list / card / drag-and-drop / UI / media runtime / R2 / ImgBB / Telegram sender / chat runtime / cron.
- `ensureBoardManagementRecoverable` hanya placeholder; assertion strict minimal-1-board_admin ditunda.
- Removed `limited_guest` tidak otomatis di-cleanup dari `workspace_members` (akan di-handle cron purge Tahap 15).
- Cron untuk mark expired board_invitations belum dibuat; inline check saat accept sudah cukup untuk MVP.
- Integration tests dengan miniflare ditunda ke Tahap 16; Tahap 8 memakai source-level + resolver tests.

## 18. Kesiapan Tahap Berikutnya

Tahap 9 = **Frontend Auth dan Protected Layout** (SvelteKit + Tailwind + Firebase Auth + integrasi `/auth/session`). Backend Tahap 5–8 sudah siap sebagai dependensi:

- `GET /me`, `POST /auth/session` (Tahap 5).
- `GET /permissions/effective` untuk hide/show tombol (Tahap 6).
- `GET /workspaces`, `/workspaces/:id`, `/workspaces/:id/boards`, `/boards/:id`, invitation list (Tahap 7–8).
- Mutation endpoints yang butuh UI form (Tahap 7–8).

Tahap 9 tidak akan menyentuh Worker lagi kecuali menambah CORS origin production.
