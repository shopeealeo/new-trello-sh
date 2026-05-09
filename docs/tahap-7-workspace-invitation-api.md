# Spec Tahap 7 — Workspace API dan Workspace Invitation API

> Tahap 7 membangun API mutation pertama New Trello: workspace + workspace invitation + workspace member. Semua endpoint mutation wajib `requirePermission()` (kecuali `POST /workspaces` yang memakai master-account policy) dan wajib `Activity_Logs` + `Realtime_Outbox` + idempotency via `mutation_id`.

---

## 1. Ringkasan Tahap 7

Yang dibangun:

- **Routes** (`apps/worker/src/routes/`):
  - `workspaces.ts` — list, create, detail, patch, archive, restore, soft delete.
  - `workspace-invitations.ts` — list, create, revoke.
  - `workspace-invitations.ts::invitationAcceptRoutes` — accept (mount di `/invitations`).
  - `workspace-members.ts` — list, update role/access_scope, remove.
- **Services** (`apps/worker/src/workspaces/`):
  - `workspace-service.ts` — listWorkspacesForUser, createWorkspace, getWorkspaceDetail, updateWorkspace, archive/restore/softDelete, isActiveMasterAccount.
  - `workspace-invitation-service.ts` — list, create (idempotent resend), revoke, accept, createInvitationTokenHash.
  - `workspace-member-service.ts` — listWorkspaceMembers, updateWorkspaceMember, removeWorkspaceMember, ensureAtLeastOneOwner.
  - `workspace-slug.ts` — slugifyWorkspaceName, ensureUniqueWorkspaceSlug.
  - `workspace-idempotency.ts` — beginIdempotentMutation, completeIdempotentMutation, hashRequestPayload.
- **Validators** (di `@new-trello/shared`):
  - `validateCreateWorkspaceRequest`, `validateUpdateWorkspaceRequest`, `validateWorkspaceLifecycleInput`.
  - `validateCreateWorkspaceInvitationRequest`, `validateRevokeInvitationRequest`, `validateAcceptInvitationRequest`.
  - `validateUpdateWorkspaceMemberRequest`, `validateRemoveWorkspaceMemberRequest`.
- **Tests**: 97 tests (50 baru di `src/workspaces/__tests__/`).
- **Docs**: `docs/tahap-7-workspace-invitation-api.md`.

Belum dibangun: board API, board-scoped invitation, list/card, media runtime, UI.

## 2. API Route Map

| Method | Path | Auth | Permission |
| --- | --- | --- | --- |
| GET | `/workspaces` | Bearer | (hanya user valid) |
| POST | `/workspaces` | Bearer | **master account policy** (bukan requirePermission) |
| GET | `/workspaces/:workspaceId` | Bearer | `workspace.view` |
| PATCH | `/workspaces/:workspaceId` | Bearer | `workspace.update` |
| POST | `/workspaces/:workspaceId/archive` | Bearer | `workspace.update` |
| POST | `/workspaces/:workspaceId/restore` | Bearer | `workspace.update` |
| DELETE | `/workspaces/:workspaceId` | Bearer | `workspace.delete` |
| GET | `/workspaces/:workspaceId/invitations` | Bearer | `workspace.invite_member` |
| POST | `/workspaces/:workspaceId/invitations` | Bearer | `workspace.invite_member` |
| POST | `/workspaces/:workspaceId/invitations/:invitationId/revoke` | Bearer | `workspace.invite_member` |
| POST | `/invitations/workspace/:invitationId/accept` | Bearer | (login-by-email match) |
| GET | `/workspaces/:workspaceId/members` | Bearer | `workspace.view` |
| PATCH | `/workspaces/:workspaceId/members/:userId` | Bearer | `workspace.manage_roles` |
| DELETE | `/workspaces/:workspaceId/members/:userId` | Bearer | `workspace.remove_member` |

## 3. Create Workspace Master Account Policy

`POST /workspaces` **tidak** memakai `requirePermission('workspace.create_board')`. Alasan:

- Workspace belum ada saat endpoint dipanggil → tidak ada `workspace_id` → permission engine tidak punya scope yang valid.
- `workspace.create_board` berlaku untuk membuat **board** di workspace existing.

Policy yang dipakai:

1. User valid (Firebase ID token terverifikasi).
2. `users.status = 'active'`.
3. `subject.is_master_account === true` (sudah di-cache dari `loadPermissionSubject`).
4. Double-check live `isActiveMasterAccount(db, email)` — karena status master bisa berubah antara /me dan POST.

Jika bukan master → **403 FORBIDDEN** dengan pesan: *"Anda belum memiliki izin untuk membuat ruang kerja."*

Setelah workspace dibuat:
- Row `workspaces` dibuat.
- Row `workspace_members` dibuat dengan `role='owner'`, `access_scope='full_workspace'`, `status='active'`.
- Slug auto-generate unique via `slugifyWorkspaceName` + `ensureUniqueWorkspaceSlug`.
- Activity log `workspace.created` + Realtime outbox `workspace/created` dalam D1 batch yang sama.

Master account **tetap bukan super admin**. Master tidak otomatis melihat workspace master lain.

## 4. Workspace Visibility Rules

`GET /workspaces` (tanpa `requirePermission`):

- Kembalikan workspaces dimana user punya `workspace_members` aktif.
- Exclude `deleted_at != NULL`.
- Default exclude archived; `?include_archived=true` masuk jika user punya akses.
- `can_create_workspace` = `is_master_account === true`.

Master account saja tidak cukup untuk melihat workspace: harus ada row `workspace_members` aktif (dibuat saat pembuatan / accept invitation).

## 5. Workspace Update / Archive / Delete Rules

Semua memakai **optimistic concurrency** via `server_revision`:

- Client kirim `expected_revision`.
- Worker `WHERE id=? AND server_revision=?`.
- Mismatch → 409 Conflict: *"Ruang kerja sudah diperbarui oleh pengguna lain."*.

Archive (`archived_at != NULL`, `deleted_at IS NULL`), restore (`archived_at = NULL`), soft delete (`deleted_at != NULL`). Tidak pernah hard delete di Tahap 7.

Permission default:
- PATCH / archive / restore → `workspace.update` (owner + admin).
- DELETE → `workspace.delete` (hanya owner by default).

Aktivitas tercatat:
- `workspace.updated` / `workspace.archived` / `workspace.restored` / `workspace.deleted` di `activity_logs`.
- Envelope `workspace/updated|archived|restored|deleted` di `realtime_outbox`.

## 6. Workspace Invitation Rules

- Hanya role invite yang diizinkan: `admin`, `manager`, `member`, `viewer`, `limited_guest`. `owner` **tidak** boleh diundang (ditolak validator).
- `limited_guest` wajib pasangan `assigned_boards_only` (ditolak validator dan CHECK D1).
- Default `expires_in_days = 7`, range valid `[1, 90]`.
- Duplicate pending untuk (workspace_id, email) **tidak** menghasilkan row baru; existing row di-*refresh*: role + access_scope + expires_at + updated_at + new token_hash + `server_revision++`. Activity log tetap dicatat (resend).
- Jika email sudah active workspace_member → 409: *"User ini sudah menjadi anggota ruang kerja."*.
- Token `token_hash` disimpan (SHA-256 dari `workspaceId:email:rawToken`). Raw token tidak pernah di-return di response; Tahap 7 memakai login-based claim.
- Activity log `invitation.sent`, realtime outbox `workspace_invitation/created` atau `updated` pada resend.

Revoke:
- Hanya status `pending` bisa di-revoke.
- Set `status='revoked'`, `revoked_at`, `revoked_by`, increment `server_revision`.
- Activity log `invitation.revoked`, outbox `workspace_invitation/deleted`.
- Pesan sukses: *"Undangan berhasil dicabut."*.

## 7. Accept Workspace Invitation Flow

Endpoint: `POST /invitations/workspace/:invitationId/accept`.

Langkah-langkah:

1. Verify Firebase token (middleware).
2. Load invitation; jika tidak ada → 404 *"Undangan tidak ditemukan."*.
3. Cek status:
   - `revoked` → 409 *"Undangan sudah dicabut."*.
   - `accepted` → 409 *"Undangan sudah diterima sebelumnya."*.
   - `expired` atau `expires_at <= now` → update ke `expired` in place → 409 *"Undangan sudah kedaluwarsa."*.
4. Cek `invitation.email === normalized user email` → jika tidak → 403 *"Email login tidak cocok dengan email undangan."*.
5. Idempotent membership insert:
   - Jika user sudah workspace_member aktif → skip INSERT (tidak re-create), tetap mark invitation accepted.
   - Jika belum → INSERT workspace_members dengan role + access_scope dari invitation.
6. UPDATE invitation → `accepted`, `accepted_by`, `accepted_at`, `server_revision++`.
7. Activity log `invitation.accepted` + (kalau new member) `workspace.member.added`.
8. Realtime outbox `workspace_member/created` (kalau membership baru).
9. Response:
   ```json
   { "ok": true, "data": { "invitation": {...}, "membership": {...}, "message": "Undangan berhasil diterima." } }
   ```

Sebagai catatan: login-based claim otomatis di `POST /auth/session` (Tahap 5) tetap berfungsi. Endpoint accept ini memberi kontrol eksplisit untuk UI yang mau accept manual dari halaman undangan.

## 8. Workspace Member Management

- **List**: join `workspace_members` + `users`, sort by display_name. Default exclude `status='removed'` kecuali `?include_removed=true` (service-level; tidak dipasang di route Tahap 7).
- **PATCH role / access_scope**:
  - Actor harus ada di `workspace_members` aktif di workspace ini.
  - Non-owner actor tidak boleh memodifikasi `role='owner'` target.
  - Jika akan menurunkan owner terakhir → 409 *"Ruang kerja harus memiliki minimal satu pemilik."*.
  - Validator enforce `limited_guest ⇒ assigned_boards_only`.
- **Remove** (soft):
  - `status='removed'`.
  - Tidak pernah hard DELETE.
  - Proteksi owner terakhir sama dengan PATCH.
- Pesan sukses: *"Anggota berhasil dihapus dari ruang kerja."*.

## 9. Idempotency Strategy

File: `workspace-idempotency.ts`. Berbasis tabel `idempotency_keys`.

Flow per endpoint mutation:

1. Hash body payload: `sha256Hex(JSON.stringify(payload))`.
2. `beginIdempotentMutation`:
   - **`replay`**: row existing dengan status `succeeded` dan `request_hash` sama → response dari cache.
   - **`conflict`** (dilempar sebagai 409): row existing dengan `request_hash` berbeda → "*Permintaan ini sudah pernah digunakan dengan isi berbeda.*"
   - **`proceed`**: tidak ada row atau row `in_flight`/`failed` → lanjut mutation.
3. Worker jalankan mutation.
4. `completeIdempotentMutation` menyimpan `response_json` + set status `succeeded`.

Diterapkan di:
- POST /workspaces
- PATCH /workspaces/:id
- POST /workspaces/:id/archive | /restore
- DELETE /workspaces/:id
- POST /workspaces/:id/invitations
- POST /workspaces/:id/invitations/:invId/revoke
- POST /invitations/workspace/:invId/accept
- PATCH /workspaces/:id/members/:user
- DELETE /workspaces/:id/members/:user

Scope ttl default 24 jam. TTL cleanup di Tahap 15 (cron purge).

## 10. Activity Log Strategy

Action types yang ditulis:

- `workspace.created` (category=structure_changes)
- `workspace.updated` (category=edits, before/after JSON)
- `workspace.archived` (category=structure_changes)
- `workspace.restored` (category=structure_changes)
- `workspace.deleted` (category=deletions)
- `invitation.sent` (category=invitations) — juga untuk resend dengan `metadata_json.resend=true`.
- `invitation.revoked` (category=invitations)
- `invitation.accepted` (category=invitations)
- `workspace.member.added` (category=invitations)
- `workspace.member.role_changed` (category=permissions, before/after JSON)
- `workspace.member.removed` (category=permissions)

Visibility scope default `workspace_members`. Summary Bahasa Indonesia per action. Deep link URI `/w/{workspaceId}` untuk navigasi UI Tahap 10.

Log dibuat dalam `db.batch([...])` yang sama dengan mutation → atomic. Gagal log = rollback mutation.

## 11. Realtime Outbox Strategy

Envelope (schema_version=1) dengan entity_type:
- `workspace` + actions: `created`, `updated`, `archived`, `restored`, `deleted`.
- `workspace_invitation` + actions: `created`, `updated` (resend), `deleted` (revoke).
- `workspace_member` + actions: `created`, `updated` (role/access_scope), `deleted` (remove).

Publisher ke Firebase RTDB belum aktif (Tahap 12). Row di-insert dengan `status='pending'`.

## 12. Error Response Bahasa Indonesia

| Skenario | Code | Message |
| --- | --- | --- |
| Bukan master mencoba create | `FORBIDDEN` | Anda belum memiliki izin untuk membuat ruang kerja. |
| Workspace tidak ditemukan | `FORBIDDEN` | Ruang kerja tidak ditemukan atau Anda tidak memiliki akses. |
| Revision conflict | `CONFLICT` | Ruang kerja sudah diperbarui oleh pengguna lain. |
| Email sudah member | `CONFLICT` | User ini sudah menjadi anggota ruang kerja. |
| Invitation tidak ada | `UNAUTHORIZED` | Undangan tidak ditemukan. |
| Invitation expired | `CONFLICT` | Undangan sudah kedaluwarsa. |
| Invitation revoked | `CONFLICT` | Undangan sudah dicabut. |
| Email mismatch | `FORBIDDEN` | Email login tidak cocok dengan email undangan. |
| Last owner protection | `CONFLICT` | Ruang kerja harus memiliki minimal satu pemilik. |
| Idempotency hash mismatch | `CONFLICT` | Permintaan ini sudah pernah digunakan dengan isi berbeda. |
| Success | (200/201) | "Undangan berhasil dibuat.", "Undangan berhasil dicabut.", "Ruang kerja berhasil diarsipkan.", "Ruang kerja berhasil dipulihkan.", "Ruang kerja berhasil dihapus.", "Anggota berhasil dihapus dari ruang kerja." |

## 13. Tests

**97 tests** (dari 47 sebelumnya). File baru:

| File | Test | Cakupan |
| --- | --- | --- |
| `workspace-slug.test.ts` | 5 | Slug normalization edge cases. |
| `validators.test.ts` | 17 | 7 validator baru termasuk edge case role owner, limited_guest combos, expires_in_days. |
| `workspace-routes-static.test.ts` | 23 | Source-level guards: POST /workspaces tidak pakai requirePermission('workspace.create_board'), semua service menulis Activity_Logs + Realtime_Outbox, idempotency terpasang di semua route mutation, 11 pesan Bahasa Indonesia terverifikasi hadir, soft-delete only, no SQL string interpolation. |
| `idempotency.test.ts` | 4 | beginIdempotentMutation proceed/replay/conflict/retry states dengan fake D1 stub. |

Semua pure (no miniflare). 47 test sebelumnya dari Tahap 6 tetap hijau.

## 14. Batasan Tahap 7

- **Tidak** ada board, list, card, comment API.
- **Tidak** ada UI.
- **Tidak** ada cron expire invitation (masih dilakukan inline saat accept).
- **Tidak** ada notifikasi email/Telegram saat invitation dikirim (Tahap 15).
- **Tidak** ada pagination cursor untuk invitations/members; default limit 50/200.
- `GET /workspaces` hanya mengembalikan workspace dengan `workspace_members` aktif. User yang hanya punya `board_members` (tanpa workspace_members) akan ditangani otomatis karena invitation claim membuat `limited_guest` row.

## 15. Kesiapan Tahap 8

Tahap 8 adalah **Board dan Board-Scoped Invite API**. Fondasi siap:

- `requirePermission()` + context loaders (board, list, card) sudah ada dari Tahap 6.
- Service pattern dari Tahap 7 (batch + activity + outbox + idempotency) bisa di-copy untuk board.
- Validator `validateBoardInvitationInput` sudah ada di shared.
- `board_permission_overrides` + `board_members.permissions_json` sudah terdefinisi di schema.

Tahap 8 akan menambah:
- `POST /workspaces/:workspaceId/boards` (requirePermission `workspace.create_board`).
- `GET /workspaces/:workspaceId/boards`, `GET /boards/:id`, `PATCH`, `archive`, `restore`, `DELETE`.
- `GET/POST /boards/:id/invitations`, revoke, `POST /invitations/board/:id/accept`.
- `GET/PATCH /boards/:id/members`, `DELETE /boards/:id/members/:userId`.
- `POST/DELETE /boards/:id/permission-overrides/:userId/:permission` untuk override allow/deny.
- Semua lewat `requirePermission()` + Activity_Logs + Realtime_Outbox.
