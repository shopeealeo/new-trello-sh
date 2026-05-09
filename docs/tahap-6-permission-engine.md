# Spec Tahap 6 — Permission Engine, Role Matrix, dan Permission Middleware

> Dokumen ini merekam apa yang dibangun di Tahap 6: permission engine runtime New Trello di Cloudflare Worker.

---

## 1. Ringkasan Tahap 6

Tahap 6 menambahkan:

- **Role matrix runtime** (`packages/shared/src/role-matrix.ts`) dengan matriks workspace × permission, board × permission, dan chat_room × permission.
- **Context loaders** (`apps/worker/src/context/*.ts`) — workspace, board, list, card, chat room — masing-masing memuat resource + membership + overrides via prepared statements.
- **Permission service** (`apps/worker/src/permissions/permission-service.ts`) — pure resolver (`resolvePermission`) + async orchestrator (`hasPermission`) dengan urutan prioritas 16 langkah.
- **Permission middleware** (`requirePermission`) — Hono middleware yang memverifikasi user → load context → cek permission → denied → 403 Bahasa Indonesia.
- **Effective permissions service** — batch evaluasi seluruh permission keys untuk scope yang diberikan (dipakai frontend kelak untuk hide/show tombol).
- **Route baru**: `GET /permissions/effective?workspace_id=…&board_id=…&card_id=…&chat_room_id=…` (read-only, protected).
- **Visibility refinement**: `getVisibleBoards` sekarang menghormati prioritas owner/admin/member × access_scope × visibility, dan diuji urutan claim → visibility di session flow.
- **Test suite**: 47 unit tests, semua pass. `npm run test` / `npm run test:worker`.

Tahap 6 **tidak** menambah mutation API, UI, runtime media/Telegram/chat.

## 2. Prinsip Permission

1. **Deny by default.** Fallback akhir selalu deny.
2. **Server-side only.** Middleware wajib di setiap mutation endpoint Tahap 7+.
3. **Master account bukan super admin.** Status master hanya memberi izin membuat workspace; tidak memberi akses ke workspace lain.
4. **Workspace owner punya full control di workspace-nya sendiri.** Shortcut ALLOW untuk scope non-system, kecuali ada explicit deny.
5. **Explicit deny menang dari allow.** Override deny di tabel apa pun mengakhiri evaluasi.
6. **Board-level override mengalahkan workspace role default.**
7. **`limited_guest` selalu `assigned_boards_only`.** Schema CHECK constraint enforce.
8. **`full_workspace` bukan berarti semua aksi.** Matrix role tetap berlaku.
9. **`assigned_boards_only` tanpa `board_members` → 403.**
10. **Chat permission terpisah dari board permission.**
11. **Media/Telegram/label routing permission eksplisit.**
12. **Frontend hanya UX hint.** Tombol hilang di UI ≠ keamanan.
13. **Semua user-facing error dalam Bahasa Indonesia.**

## 3. Role Matrix Workspace

File: `packages/shared/src/role-matrix.ts::WORKSPACE_ROLE_MATRIX`.

| Permission | owner | admin | manager | member | viewer | limited_guest |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `workspace.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `workspace.update` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `workspace.delete` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `workspace.invite_member` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `workspace.remove_member` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `workspace.manage_roles` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `workspace.create_board` | ✓ | ✓ | ✗¹ | ✗ | ✗ | ✗ |
| `workspace.view_all_boards` | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| `workspace.view_audit_log` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `workspace.export` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |

¹ `manager` bisa `workspace.create_board` dengan override allow di `workspace_permission_overrides`.

## 4. Role Matrix Board

File: `BOARD_ROLE_MATRIX`. Ringkasan kunci:

| Permission | board_admin | manager | editor | commenter | viewer | external_client |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `board.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `board.update` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `board.invite_member` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `board.manage_roles` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `board.delete` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `list.create` / `list.update` / `list.move` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `list.archive` / `list.restore` / `list.delete` | ✓ | ✓/✓/✗ | ✗ | ✗ | ✗ | ✗ |
| `card.create` / `update` / `move` / `archive` / `restore` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `card.delete` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `card.assign_member` / `manage_labels` / `set_due_date` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `card.comment` / `comment.create` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ (by default) |
| `comment.update_own` / `delete_own` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `comment.moderate` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `attachment.upload` / `delete_own` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `attachment.moderate` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `media.capture.create` / `finalize` / `attachment.view` | ✓ | ✓ | ✓ | ✗ (view ✓) | ✗ (view ✓) | ✗ (view ✓) |
| `media.attachment.route_telegram` / `route_chat` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `label.route.*` / `telegram.target.*` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |

`external_client` diundang eksplisit (board invite). Untuk mengaktifkan komentar, tambah `board_permission_overrides` atau `board_members.permissions_json` allow.

## 5. Role Matrix Chat Room

| Permission | room_owner | room_admin | moderator | member | commenter | viewer |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `chat.room.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `chat.room.send_message` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `chat.room.reply` | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| `chat.room.delete_own_message` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| `chat.room.delete_any_message` | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| `chat.room.manage_members` | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| `chat.room.manage_settings` | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| `chat.room.view_history` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `chat.room.attach_file` | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |

## 6. Permission Keys

Sumber: `packages/shared/src/permissions.ts`. Dikategorikan:

- **Workspace (10)** — view/update/delete/invite_member/remove_member/manage_roles/create_board/view_all_boards/view_audit_log/export.
- **Board (9)** — view/update/archive/restore/delete/invite_member/manage_roles/view_activity/export.
- **List (7)** — create/update/move/archive/restore/delete + list.move_to_board + list.preference.update_own.
- **Card (13)** — view/create/update/move/archive/restore/delete/assign_member/manage_labels/set_due_date/comment/upload_attachment/view_activity.
- **Comment (4)** — create/update_own/delete_own/moderate.
- **Attachment (3)** — upload/delete_own/moderate.
- **Audit (1)** — audit_log.view.
- **Backup (3)**, **Purge (2)**, **System (4)** — administratif.
- **Chat (9)** — room.view/send_message/reply/delete_own_message/delete_any_message/manage_members/manage_settings/view_history/attach_file.
- **Media (8)** — capture.create/finalize, attachment.view/delete, route_telegram/route_chat/retry_upload/manage_provider.
- **Telegram target (5)** — create/update/delete/enable/disable.
- **Label route (5)** — create/update/delete/enable/disable.

Permission engine menerima `PermissionKeyExpanded` (union dari baseline + Tahap 4.1 additions).

## 7. Access Scope

- **`full_workspace`**:
  - User melihat semua board di workspace yang `visibility='workspace'`.
  - Board role "virtual" di-derive dari workspace role: owner/admin→board_admin, manager→manager, member→editor, viewer→viewer.
  - Kalau user punya row `board_members`, board role spesifik **menimpa** virtual.
- **`assigned_boards_only`**:
  - User hanya bisa melihat/aksi board yang dia punya `board_members` aktif.
  - Workspace-wide permission seperti `workspace.view_all_boards` → deny.
  - `limited_guest` selalu di sini (dienforce CHECK constraint).

## 8. Override Priority

Urutan evaluasi (pertama yang match menang):

1. User tidak aktif → `DENIED_USER_INACTIVE`.
2. Permission key tidak dikenal → `DENIED_UNKNOWN_PERMISSION`.
3. Target resource tidak ada / `deleted_at != NULL` → `DENIED_TARGET_INACCESSIBLE`.
4. **Explicit DENY sweep** (semua empat):
   1. `workspace_permission_overrides.effect='deny'`
   2. `board_permission_overrides.effect='deny'`
   3. `chat_room_permission_overrides.effect='deny'`
   4. `board_members.permissions_json[key]='deny'`
5. **Workspace owner shortcut**: bila user = `owner` di workspace target dan scope ∈ non-system → ALLOW.
6. **Explicit ALLOW sweep** (empat-empat):
   1. workspace override allow
   2. board override allow
   3. chat override allow
   4. inline permissions_json allow
7. **Chat role default** (scope = chat).
8. **Board role default** (scope ∈ board/list/card/comment/attachment/media). Termasuk virtual board role untuk full_workspace tanpa board_members.
9. **Ownership fallback** untuk `comment.update_own`, `comment.delete_own`, `attachment.delete_own` bila `resourceOwnerId === user.id`.
10. **Workspace role default** (scope = workspace).
11. **Fallback**: deny.

## 9. Decision Tree `hasPermission`

```
hasPermission({ db, subject, permission, context })
   │
   ▼
1. Validate key (isPermissionKeyExpanded)
   │
   ▼
2. Pick loader based on context (chat_room_id > card_id > list_id > board_id > workspace_id)
   │
   ▼
3. Load context rows (prepared statements)
   │
   ▼
4. resolvePermission(pure) — decision + reason + source
   │
   ▼
5. Return PermissionDecision
```

Catatan: untuk mutation nanti, caller bisa reuse loaded context + panggil `resolvePermission` beberapa kali tanpa hit DB ulang. `getEffectivePermissions` memanfaatkan pola ini.

## 10. Context Loaders

| File | Fungsi | Load |
| --- | --- | --- |
| `context/workspace-context.ts` | `loadWorkspaceContext(db, userId, workspaceId)` | workspace row, workspace_members aktif, workspace_permission_overrides aktif. |
| `context/board-context.ts` | `loadBoardContext(db, userId, boardId)` | board row + fold workspace context, board_members aktif, board_permission_overrides aktif, parsed `permissions_json`. |
| `context/list-context.ts` | `loadListContext(db, userId, listId)` | fold `loadBoardContext` via `list.board_id`. |
| `context/card-context.ts` | `loadCardContext(db, userId, cardId)` | card metadata + fold `loadBoardContext` + `resourceOwnerId` utk ownership. |
| `context/chat-room-context.ts` | `loadChatRoomContext(db, userId, roomId)` | chat_room + fold parent (board or workspace), chat_room_members aktif, chat_room_permission_overrides. |

Semua loader pakai prepared statements. Tidak ada interpolasi SQL.

## 11. Middleware `requirePermission`

File: `apps/worker/src/permissions/permission-middleware.ts`.

```
requirePermission('card.move', (c) => ({ card_id: c.req.param('cardId') }))
```

Behavior:

1. `loadPermissionSubject` → cari `users` by `firebase_uid` atau email; cek `status='active'`, cek `master_accounts` (hanya untuk flag `is_master_account`).
2. Resolve context dari getter.
3. `hasPermission()` → `PermissionDecision`.
4. Jika denied → `permissionDeniedError(decision, { includeDebug: !isProduction })` → 403 FORBIDDEN dengan pesan Bahasa Indonesia yang tepat untuk scope:
   - workspace → *"Anda tidak memiliki izin untuk membuka ruang kerja ini."*
   - board → *"Anda tidak memiliki izin untuk membuka papan ini."*
   - card → *"Anda tidak memiliki izin untuk membuka kartu ini."*
   - chat_room → *"Anda tidak memiliki izin untuk membuka ruang obrolan ini."*
   - media → *"Anda tidak memiliki izin untuk mengakses lampiran ini."*
   - generic → *"Anda tidak memiliki izin untuk melakukan tindakan ini."*
5. Jika allowed → `next()`.

Decisions disimpan di context var `permissionDecisions` (array) untuk diagnostik saat dev.

## 12. Effective Permissions untuk UI

File: `apps/worker/src/permissions/effective-permissions-service.ts`.

- `getEffectivePermissions({ db, subject, context })` memuat context sekali, lalu memanggil `resolvePermission` untuk setiap key relevan.
- Return shape: `{ workspace: {}, board: {}, list: {}, card: {}, comment: {}, attachment: {}, chat: {}, media: {}, system: {} }` dengan `key: boolean`.
- Keys di luar scope yang diberikan di-skip (efisien di payload).

Endpoint: `GET /permissions/effective?workspace_id=…&board_id=…&card_id=…&chat_room_id=…`.

Contoh response:

```json
{
  "ok": true,
  "data": {
    "permissions": {
      "workspace": { "workspace.view": true, "workspace.update": false, ... },
      "board": { "board.view": true, "board.invite_member": false, ... },
      "card": { "card.move": true, "card.delete": false },
      ...
    },
    "is_master_account": false,
    "user_id": "uuid",
    "context": { "workspace_id": "uuid", "board_id": "uuid", "card_id": null, "chat_room_id": null }
  }
}
```

## 13. Visible Workspaces & Boards

File: `apps/worker/src/auth/visibility-service.ts`.

- `getVisibleWorkspaces`: workspaces yang user punya row aktif di `workspace_members` (termasuk `limited_guest`).
- `getVisibleBoards` (refined Tahap 6):
  - Case A: explicit `board_members` aktif → always visible.
  - Case B: `access_scope='full_workspace'` + role `owner`/`admin` → semua board (termasuk `private`/`assigned_only`).
  - Case C: `access_scope='full_workspace'` + role lain → hanya board `visibility='workspace'`.
  - `deleted_at != NULL` → selalu hidden.

Master account yang bukan workspace member tidak melihat workspace master lain (konsisten dengan Tahap 3 permission model).

## 14. Perbaikan Visibility Setelah Invitation Claim

Tahap 5 sudah benar memanggil `claimAllInvitations` sebelum `getVisibleBoards`/`getVisibleWorkspaces`. Tahap 6 menambah:

- Test `visibility-after-invite.test.ts` yang memastikan urutan kode `claimAllInvitations(db...)` muncul **sebelum** `getVisibleBoards(db, user.id)` di `session-service.ts`. Ini guard terhadap refactor di masa depan.
- `getVisibleBoards` disesuaikan agar konsisten dengan permission engine owner/admin shortcut.

Jadi, user yang baru pertama login dengan board invitation pending akan langsung melihat board tersebut di response `POST /auth/session` tanpa perlu login ulang.

## 15. Test Matrix

Total **47 tests pass** dalam 3 file:

| File | Test count | Cakupan |
| --- | --- | --- |
| `role-matrix.test.ts` | 16 | Matriks workspace/board/chat konsisten dengan spec Tahap 3. |
| `permission-service.test.ts` | 29 | Scope classifier, owner shortcut, master-not-super-admin, admin/manager/viewer defaults, override allow, assigned_boards_only, board_admin invite, editor vs commenter, external_client default + override, explicit deny beats allow (override + inline), chat viewer/member/moderator/non-member, media finalize, ownership fallback, user inactive, unknown key. |
| `visibility-after-invite.test.ts` | 2 | Urutan claim→visibility dan urutan middleware auth route. |

Semua test pure (tidak butuh D1/miniflare). Integration test dengan Workers runtime bisa dibuat di Tahap 16.

## 16. Error Messages Bahasa Indonesia

Tambahan di Tahap 6 (`permission-errors.ts`):

- `workspace` scope: *"Anda tidak memiliki izin untuk membuka ruang kerja ini."*
- `board` scope: *"Anda tidak memiliki izin untuk membuka papan ini."*
- `card` / `list` scope: *"Anda tidak memiliki izin untuk membuka kartu ini."*
- `chat_room` scope: *"Anda tidak memiliki izin untuk membuka ruang obrolan ini."*
- `media` / `attachment` scope: *"Anda tidak memiliki izin untuk mengakses lampiran ini."*
- Fallback: *"Anda tidak memiliki izin untuk melakukan tindakan ini."*

Semua wrapped dalam `{ ok:false, error:{ code:'FORBIDDEN', message, details:{ permission, reason[, debug] } } }`. Di production, `debug` tidak di-include.

## 17. Batasan Tahap 6

- **Tidak** ada mutation endpoint baru (workspace/board/card CRUD).
- **Tidak** ada permission update API (add/remove override). Itu Tahap 7/8/10.
- **Tidak** menulis ke `activity_logs` saat denied (anti-spam; rate-limited security log di Tahap 16).
- **Tidak** menangani `system.*` permissions (platform_admin belum aktif).
- `board.archive_*` / `board.restore` permissions masih mengikuti matrix default; runtime archive/restore API di Tahap 8.
- Chat room membership tidak otomatis dibuat untuk owner; creator room harus insert `chat_room_members` dengan role `room_owner` saat create (Tahap 13).

## 18. Kesiapan Tahap 7

Tahap 7 adalah **Workspace dan Invitation API** dengan `requirePermission()` aktif.

Fondasi siap:

- `requirePermission('workspace.create_board')`, `requirePermission('workspace.invite_member')`, dll tinggal dipakai di route baru.
- Context loader bisa menerima `workspaceId`/`boardId` dari URL param.
- `activity-log-service` + `realtime-outbox-service` siap dipakai saat mutation.
- `idempotency-service` skeleton siap diperluas dengan `beginMutation` + response cache.
- Validator dari `packages/shared/src/validators/` bisa dipakai di handler.

Tahap 7 akan menambah:
- `POST /workspaces` (master only).
- `GET /workspaces/:id`, `PATCH`, `DELETE` (soft).
- `POST /workspaces/:id/invitations`, `POST /invitations/accept`, `POST /workspaces/:id/invitations/:inv/revoke`.
- `GET /workspaces/:id/members`, `PATCH /workspaces/:id/members/:user/role`, `DELETE /workspaces/:id/members/:user`.
- Semua lewat `requirePermission()` + `Activity_Logs` + `Realtime_Outbox`.

Siap lanjut kapan pun Anda minta.
