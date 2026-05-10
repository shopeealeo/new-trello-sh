---
inclusion: always
---

# Steering: Roadmap 16 Tahap New Trello

> Ini roadmap canonical. Setiap tahap harus selesai dan dilaporkan sebelum lanjut ke tahap berikutnya. Tidak ada fitur yang dibangun "sekalian" di tahap yang salah.

## Ringkasan

| Tahap | Judul | Status |
| --- | --- | --- |
| 1 | Inisialisasi Project Baru dan Blueprint Arsitektur | ✅ Selesai |
| 2 | Kiro Steering Files | ✅ Selesai |
| 3 | Product Spec: Master Account, Invite, Permission | ✅ Selesai |
| 4 | D1 Database Schema | ✅ Selesai |
| 4.1 | Media Capture, R2, Telegram, Chat Room, Tag Routing (addendum) | ✅ Selesai |
| 5 | Firebase Auth Verification dan User Mapping | ✅ Selesai |
| 6 | Permission Engine | ✅ Selesai |
| 7 | Workspace dan Invitation API | ✅ Selesai |
| 8 | Board dan Board-Scoped Invite API | ✅ Selesai |
| 9 | Frontend Auth dan Protected Layout | ✅ Selesai |
| 10 | Workspace, Board, Member, dan Invite UI | ✅ Selesai |
| 11 | Kanban MVP Optimistic UI | ✅ Selesai |
| 12 | Realtime Event Envelope dan Outbox | ✅ Selesai |
| 13 | Activity Log dan Command Center | ✅ Selesai |
| 14 | Media Upload ImgBB dan ImageKit Fallback | ✅ Selesai |
| 15 | Cron Backup, Google Sheets Export, dan Data Retention | ✅ Selesai |
| 16 | Testing, Security Review, dan Deployment | ✅ Selesai |

---

## Tahap 1 — Inisialisasi Project Baru dan Blueprint Arsitektur

**Tujuan:** Menyiapkan fondasi repository, struktur folder monorepo, dan blueprint arsitektur lengkap sebagai referensi pengembangan.

**Output:**
- Monorepo root dengan `package.json` (npm workspaces).
- Struktur folder `apps/web`, `apps/worker`, `packages/shared`, `migrations`, `scripts`, `docs`, `.kiro/steering`.
- `README.md`, `.env.example` (placeholder-only), `.gitignore`.
- `docs/tahap-1-blueprint-project.md` — blueprint 20 bab lengkap.

**Belum boleh:**
- Implementasi fitur apa pun.
- Install dependency.
- Schema D1 final.
- Login Firebase.
- Kanban UI.

---

## Tahap 2 — Kiro Steering Files

**Tujuan:** Mengunci arsitektur, permission, konvensi, dan aturan bahasa dalam bentuk steering files agar pengembangan selanjutnya konsisten.

**Output:**
- 15 file di `.kiro/steering/`: `product.md`, `tech-stack.md`, `architecture.md`, `permissions.md`, `database-conventions.md`, `activity-log.md`, `realtime-envelope.md`, `optimistic-ui.md`, `media-upload.md`, `security.md`, `i18n-id.md`, `coding-conventions.md`, `build-deploy.md`, `tahap-tahap.md`, `anti-ai-drift.md`.
- `.env.example` diperbaiki agar tidak mengandung email asli.
- Opsional: `git init` + commit awal (tanpa remote GitHub).
- **Tahap 2.1 cleanup** (dieksekusi di akhir Tahap 2):
  - Klarifikasi `master_account` ≠ super admin global; istilah `platform_admin` dipisah (konsep, belum diimplementasikan).
  - Standarisasi `access_scope` → `full_workspace` / `assigned_boards_only` (menghapus `all_boards`).
  - Sinkronisasi status Tahap 2 di README + roadmap.

**Belum boleh:**
- Implementasi API, UI, schema, login, atau fitur apa pun.
- Membuat GitHub repository remote.

---

## Tahap 3 — Product Spec: Master Account, Invite, Permission

**Tujuan:** Menulis spesifikasi produk detail untuk tiga fitur fondasional: master account, sistem undangan (workspace + board), dan model permission. Ini adalah blueprint per-fitur sebelum schema dan kode ditulis.

**Status:** ✅ Selesai.

**Output (selesai):**
- `docs/tahap-3-spec-master-account.md` — definisi master_account vs platform_admin, alur login master, alur create workspace, data model konseptual, 12 edge case, acceptance criteria.
- `docs/tahap-3-spec-invitation-system.md` — workspace + board invitation flow, state machine (pending/accepted/revoked/expired), token hashing, duplicate rules, 15 edge case, data model konseptual, acceptance criteria.
- `docs/tahap-3-spec-permission-model.md` — 6 role workspace + 6 role board, ~50 permission key, matrix lengkap workspace × permission dan board × permission, override rules, decision tree + pseudo-code algoritma, 14 skenario, acceptance criteria.

**Belum boleh:**
- Schema SQL.
- Kode Worker.
- UI.

---

## Tahap 4 — D1 Database Schema

**Tujuan:** Mendesain dan menulis schema inti D1 + foundation untuk data lifecycle, backup via Google Apps Script, purge, dan Telegram notification. Migration pertama yang siap di-apply ke dev D1.

**Status:** ✅ Selesai.

**Output (selesai):**
- `migrations/0001_init.sql` — 35 tabel inti (identity, kanban, audit, realtime, notification, idempotency/job control, analytics/search foundation).
- `packages/shared/src/enums.ts` — 20 enum union (roles, statuses, retention modes, dll).
- `packages/shared/src/permissions.ts` — ~60 permission keys termasuk system scope.
- `packages/shared/src/lifecycle.ts` — konstanta retention + helper `normalizeRetentionMonth`, `getTargetBackupMonth`, `isEligibleForHistoricalPurge`, `getActiveRetentionMonths`.
- `packages/shared/src/types/` — 9 file types per domain.
- `packages/shared/src/validators/` — hand-rolled validators (common, identity, invitation, permission, lifecycle) dengan `ValidationError` class; belum pakai zod (zod dipasang di Tahap 5 jika diperlukan).
- `packages/shared/src/index.ts` — barrel export.
- `packages/shared/package.json` — `@new-trello/shared` v0.1.0 tanpa dependency.
- `.env.example` — tambah Telegram, GAS backup, data lifecycle placeholders.
- `docs/tahap-4-d1-database-schema.md` — dokumentasi schema 20 bab.
- `docs/tahap-4-backup-gas-telegram-contract.md` — kontrak Worker ↔ GAS ↔ Telegram dengan template pesan Bahasa Indonesia.

**Belum boleh:**
- Worker logic runtime.
- UI.
- Cron implementation penuh.
- Google Apps Script production code.
- Telegram sender runtime.

---

## Tahap 4.1 — Media Capture, R2, Telegram, Internal Chat, dan Tag Routing Schema Addendum

**Tujuan:** Addendum Tahap 4. Menambahkan schema dan foundation untuk kamera HP → temporary R2 staging → Telegram photo send → ImgBB canonical replacement, internal chat room seperti Slack, dan routing berdasarkan label/tag.

**Status:** ✅ Selesai.

**Output (selesai):**
- `migrations/0002_media_chat_routing.sql` — ALTER `attachments` (15 kolom baru: list_id, checksum, canonical_*, source_*, r2_*, imgbb_*, imagekit_*, upload_status, retry_*) dan `labels` (5 kolom baru: color_name, color_hex, text_color_hex, position, is_active); 16 tabel baru (media_capture_sessions, media_capture_items, attachment_provider_assets, media_delivery_jobs, telegram_targets, label_routes, label_route_targets, chat_profiles, chat_rooms, chat_room_members, chat_room_permission_overrides, chat_messages, chat_message_attachments, chat_reactions, chat_read_receipts, user_list_preferences).
- `packages/shared/src/enums.ts` — 12 enum union baru (MediaCaptureSessionStatus, MediaCaptureItemStatus, AttachmentProviderAssetStatus, AttachmentProviderExtended, MediaDeliveryJobType, MediaDeliveryJobStatus, TelegramTargetType, LabelRouteTargetType, ChatRoomType, ChatRoomVisibility, ChatRoomRole, ChatMessageType, ChatMessageSourceType, ChatMessageVisibilityScope).
- `packages/shared/src/permissions.ts` — permission keys baru: CHAT_PERMISSIONS (9), MEDIA_PERMISSIONS (8), TELEGRAM_TARGET_PERMISSIONS (5), LABEL_ROUTE_PERMISSIONS (5), LIST_PREFERENCE_PERMISSIONS (2); `PermissionKeyExpanded` + `ALL_PERMISSIONS_EXPANDED`.
- `packages/shared/src/types/media.ts` — 7 interfaces (MediaCaptureSessionRow, MediaCaptureItemRow, AttachmentProviderAssetRow, MediaDeliveryJobRow, TelegramTargetRow, LabelRouteRow, LabelRouteTargetRow) + `FinalCardSnapshot`.
- `packages/shared/src/types/chat.ts` — 8 interfaces (ChatProfileRow, ChatRoomRow, ChatRoomMemberRow, ChatRoomPermissionOverrideRow, ChatMessageRow, ChatMessageAttachmentRow, ChatReactionRow, ChatReadReceiptRow).
- `packages/shared/src/types/list-preferences.ts` — `UserListPreferenceRow`.
- `packages/shared/src/validators/media.ts` — hand-rolled: validateCreateMediaCaptureSessionInput, validateFinalizeMediaCaptureSessionInput, validateCreateTelegramTargetInput, validateCreateLabelRouteInput, validateMediaDeliveryJobInput.
- `packages/shared/src/validators/chat.ts` — hand-rolled: validateCreateChatRoomInput, validateCreateChatMessageInput, validateUpdateChatRoomMemberInput, validateChatPermissionOverrideInput.
- `.env.example` — R2_BUCKET_NAME, R2_PUBLIC_BASE_URL, MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY, MEDIA_UPLOAD_MAX_RETRY_DAYS, R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS, TELEGRAM_DEFAULT_CHAT_ID (placeholder).
- `docs/tahap-4-1-media-chat-routing-design.md` — 20 bab desain media/chat/routing + diagram teks pipeline.
- Cross-reference ditambah di `docs/tahap-4-d1-database-schema.md` dan `docs/tahap-4-backup-gas-telegram-contract.md`.

**Belum boleh:**
- Worker upload runtime.
- UI chat room atau card drawer.
- Telegram sender penuh (sendPhoto runtime).
- ImgBB uploader runtime.
- Cloudflare R2 runtime integration.
- Cron penuh untuk retry ImgBB atau delete R2.

---

## Tahap 5 — Firebase Auth Verification dan User Mapping

**Tujuan:** Scaffold Cloudflare Worker dengan Hono.js dan endpoint untuk auth. Verify Firebase ID token, map user ke tabel `users`, klaim undangan yang cocok, dan kembalikan session payload.

**Status:** ✅ Selesai.

**Output (selesai):**
- `apps/worker/package.json`, `tsconfig.json`, `wrangler.toml`.
- `apps/worker/src/index.ts` — Hono app + CORS + error handler + route mount.
- `apps/worker/src/env.ts` — typed `Env`, helper `getAllowedOrigins`, `isProduction`.
- `apps/worker/src/db/d1.ts` — one/all/run/batch helpers dengan typed error.
- `apps/worker/src/http/cors.ts` — whitelist origin middleware, OPTIONS handler.
- `apps/worker/src/http/errors.ts` — `ApiError` + factory `Errors.*` (11 error codes Bahasa Indonesia).
- `apps/worker/src/http/response.ts` — `success()`, `failure()`, `failureFromUnknown()`.
- `apps/worker/src/auth/firebase-token.ts` — `verifyFirebaseIdToken` via jose + x509 public certs Google, in-memory cert cache.
- `apps/worker/src/auth/auth-middleware.ts` — `requireFirebaseAuth()`.
- `apps/worker/src/auth/session-service.ts` — `createOrRefreshSession`, `getCurrentSession`, eligibility check, upsert users.
- `apps/worker/src/auth/invitation-claim-service.ts` — `claimWorkspaceInvitations`, `claimBoardInvitations`, `expireOldInvitationsForEmail`, `countPendingInvitations`, `claimAllInvitations`.
- `apps/worker/src/auth/visibility-service.ts` — `getVisibleWorkspaces`, `getVisibleBoards`.
- `apps/worker/src/services/activity-log-service.ts` — `buildActivityLogInsert` helper.
- `apps/worker/src/services/realtime-outbox-service.ts` — `buildEventEnvelope`, `buildRealtimeOutboxInsert` (envelope schema_version=1).
- `apps/worker/src/services/idempotency-service.ts` — skeleton untuk mutation endpoints Tahap 7+.
- `apps/worker/src/utils/{ids,time,email,crypto,json}.ts`.
- `apps/worker/src/routes/health.ts`, `auth.ts`.
- `scripts/seed-master-accounts.mjs` — print-sql default, `--execute --local|--remote`.
- `docs/tahap-5-auth-user-mapping.md` — 19 bab dokumentasi.
- Root `package.json` skrip: `dev:worker`, `build:worker`, `deploy:worker`, `typecheck:worker`, `migrate:local`, `migrate:remote`, `seed:master`.

**Belum boleh:**
- UI SvelteKit.
- Workspace/board/list/card CRUD.
- Permission engine penuh (matrix runtime).
- Media/Telegram/chat/Backup runtime.

---

## Tahap 6 — Permission Engine

**Tujuan:** Membangun permission engine runtime, role matrix, context loaders, `requirePermission()` middleware, dan effective permission evaluator untuk UI.

**Status:** ✅ Selesai.

**Output (selesai):**
- `packages/shared/src/role-matrix.ts` — WORKSPACE_ROLE_MATRIX, BOARD_ROLE_MATRIX, CHAT_ROOM_ROLE_MATRIX + helpers.
- `apps/worker/src/permissions/permission-types.ts` — PermissionSubject, PermissionContext, LoadedPermissionContext, PermissionDecision, 15+ source/reason enums.
- `apps/worker/src/permissions/permission-service.ts` — `hasPermission()` + `resolvePermission()` (pure) dengan 11 prioritas.
- `apps/worker/src/permissions/permission-middleware.ts` — `requirePermission(key, getContext?)` + `loadPermissionSubject` (cached).
- `apps/worker/src/permissions/permission-errors.ts` — `permissionDeniedError` dengan pesan Bahasa Indonesia per scope.
- `apps/worker/src/permissions/effective-permissions-service.ts` — `getEffectivePermissions` batch evaluator.
- `apps/worker/src/permissions/role-matrix.ts` — re-export shared matrix.
- `apps/worker/src/context/{workspace,board,list,card,chat-room}-context.ts` — loaders dengan prepared statement.
- `apps/worker/src/routes/permissions.ts` — `GET /permissions/effective` read-only endpoint.
- `apps/worker/src/auth/visibility-service.ts` — `getVisibleBoards` refined (owner/admin full, member full_workspace non-private, assigned_boards_only via board_members).
- `apps/worker/src/permissions/__tests__/*.ts` — 47 unit tests (role matrix + permission resolver + visibility-after-invite ordering).
- `apps/worker/vitest.config.ts` — vitest config dengan alias `@new-trello/shared`.
- `docs/tahap-6-permission-engine.md` — 18 bab dokumentasi.

**Belum boleh:**
- Mutation API (workspace/board/card/list CRUD).
- Permission update API (override add/remove).
- UI frontend.

---

## Tahap 7 — Workspace dan Invitation API

**Tujuan:** Membangun Workspace API, Workspace Invitation API, dan Workspace Member API dengan `requirePermission()` + Activity_Logs + Realtime_Outbox + idempotency.

**Status:** ✅ Selesai.

**Output (selesai):**
- `apps/worker/src/routes/workspaces.ts` (7 endpoint: list, create, detail, patch, archive, restore, soft delete).
- `apps/worker/src/routes/workspace-invitations.ts` (list, create, revoke) + `invitationAcceptRoutes` (accept).
- `apps/worker/src/routes/workspace-members.ts` (list, update role, remove).
- `apps/worker/src/workspaces/workspace-service.ts` — list/create/get/update/archive/restore/softDelete + master check.
- `apps/worker/src/workspaces/workspace-invitation-service.ts` — list/create (idempotent resend)/revoke/accept + token hashing.
- `apps/worker/src/workspaces/workspace-member-service.ts` — list/update/remove + ensureAtLeastOneOwner.
- `apps/worker/src/workspaces/workspace-slug.ts` — slug utils.
- `apps/worker/src/workspaces/workspace-idempotency.ts` — hashRequestPayload, beginIdempotentMutation, completeIdempotentMutation.
- `apps/worker/src/workspaces/__tests__/*` — 50 new tests (slug 5, validators 17, routes static guards 23, idempotency 4, plus 1 acceptance metadata).
- Validator tambahan di `packages/shared/src/validators/identity.ts`: validateCreateWorkspaceRequest, validateUpdateWorkspaceRequest, validateWorkspaceLifecycleInput, validateCreateWorkspaceInvitationRequest, validateRevokeInvitationRequest, validateAcceptInvitationRequest, validateUpdateWorkspaceMemberRequest, validateRemoveWorkspaceMemberRequest.
- `docs/tahap-7-workspace-invitation-api.md` — 15 bab dokumentasi.
- Route mount di `apps/worker/src/index.ts`.

**Belum boleh:**
- Board/list/card CRUD (Tahap 8+).
- UI frontend.
- Media upload runtime.
- Telegram sender runtime.
- Internal chat runtime.

---

## Tahap 8 — Board dan Board-Scoped Invite API

**Tujuan:** Board CRUD, board invitation flow, board member management, dan board permission override.

**Status:** ✅ Selesai.

**Output (selesai):**
- `apps/worker/src/routes/boards.ts` + `workspaceScopedBoardRoutes` untuk list/create per workspace.
- `apps/worker/src/routes/board-invitations.ts` + `boardInvitationAcceptRoutes` untuk standalone accept.
- `apps/worker/src/routes/board-members.ts`.
- `apps/worker/src/routes/board-permissions.ts`.
- `apps/worker/src/boards/board-service.ts` — list/create/get/update/archive/restore/softDelete + count summary.
- `apps/worker/src/boards/board-invitation-service.ts` — list/create (idempotent resend)/revoke/accept + auto-create limited_guest.
- `apps/worker/src/boards/board-member-service.ts` — list/update/remove + recoverability helper.
- `apps/worker/src/boards/board-permission-service.ts` — getBoardUserPermissions/upsert/revoke override.
- `apps/worker/src/boards/board-slug.ts` + `board-idempotency.ts` (re-export Tahap 7 helper).
- Validator tambahan di `@new-trello/shared`: 11 helper baru (validateCreateBoardRequest, validateUpdateBoardRequest, validateBoardLifecycleInput, validateCreateBoardInvitationRequest, validateRevokeBoardInvitationRequest, validateAcceptBoardInvitationRequest, validateUpdateBoardMemberRequest, validateRemoveBoardMemberRequest, validateBoardPermissionOverrideRequest, validateDeleteBoardPermissionOverrideRequest) + isBoardApplicablePermission.
- `apps/worker/src/boards/__tests__/*` — 71 tests baru (168 total).
- `docs/tahap-8-board-scoped-invitation-api.md` — 18 bab.

**Belum boleh:**
- List/Card API penuh.
- Drag-and-drop.
- UI frontend.
- Media runtime.

---

## Tahap 9 — Frontend Auth dan Protected Layout

**Tujuan:** Scaffold SvelteKit + Tailwind. Login Google via Firebase, protected layout, halaman "Akun belum diundang".

**Status:** ✅ Selesai.

**Output (selesai):**
- `apps/web/` scaffold: SvelteKit 2.8 + Tailwind 3.4 + Svelte 5.28 + TypeScript strict. Adapter sementara `adapter-auto` (final diputuskan Tahap 16).
- `apps/web/src/lib/config/env.ts` — reader `PUBLIC_*` dengan validasi Bahasa Indonesia bila konfigurasi Firebase hilang.
- `apps/web/src/lib/firebase/client.ts` — singleton `initializeApp` + `getAuth` (lazy di browser saja) + `browserLocalPersistence`.
- `apps/web/src/lib/firebase/auth.ts` — `signInWithGoogle` (popup + fallback redirect), `handleRedirectResultIfNeeded`, `getFreshIdToken`, `logoutFirebase`, wrapper `subscribeAuthState`. Error dipetakan Bahasa Indonesia lewat `translateFirebaseAuthCode`.
- `apps/web/src/lib/api/*.ts` — fetch wrapper `{apiGet, apiPost, apiPatch, apiDelete, createMutationId}`, auto Bearer token, 401 → `goto('/login?reason=session_expired')`, 403 NOT_INVITED → `goto('/not-invited')`, DELETE menerima JSON body. `ApiClientError` membawa `friendlyMessage` Bahasa Indonesia. Module per domain: `auth-api`, `workspace-api`, `board-api`, `permission-api`.
- Svelte stores: `authStore` (state Firebase), `sessionStore` (bootstrap `POST /auth/session` + `signOut`), `workspaceStore` (selected workspace + cache detail board).
- `apps/web/src/lib/i18n/*.ts` — string Bahasa Indonesia untuk tombol, error, auth, workspace (label role + access scope mengikuti glosarium).
- Komponen reusable: `common/{Badge,Button,Card,EmptyState,ErrorState,LoadingState}.svelte`, `auth/{AuthLoading,GoogleLoginButton,NotInvitedCard}.svelte`, `layout/{AppShell,Sidebar,Topbar,UserMenu,WorkspaceSwitcher,BoardList}.svelte`.
- Routes: `/+page.svelte` redirector root; `/login`; `/not-invited`; `/accept-invitation` (placeholder Bahasa Indonesia); `/app/+layout.svelte` protected + auto-bootstrap sesi; `/app` dasbor; `/app/workspaces/[workspaceId]`; `/app/workspaces/[workspaceId]/boards/[boardId]` (placeholder Kanban).
- `+layout.ts` utama dan `/app/+layout.ts` mematikan SSR (`ssr=false`, `csr=true`) karena aplikasi sepenuhnya client-side.
- `apps/web/static/manifest.webmanifest` + `app.html` menautkan manifest dan `theme-color` untuk instalasi PWA dasar.
- Root `package.json` skrip aktif: `dev:web`, `build:web`, `typecheck`, `typecheck:web`, `check:web`; `dev` menginstruksikan menjalankan `dev:web` dan `dev:worker` di dua terminal.
- `docs/tahap-9-frontend-auth-protected-layout.md` — laporan 15 bab.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle sukses.
- `npm run test:worker` → 168/168 tests pass.

**Belum boleh:**
- Workspace UI mutation (Tahap 10).
- Kanban (Tahap 11).
- Realtime subscribe (Tahap 12).

---

## Tahap 10 — Workspace, Board, Member, dan Invite UI

**Tujuan:** UI untuk melihat dan mengelola workspace, board, member, undangan, dan override izin papan.

**Status:** ✅ Selesai.

**Output (selesai):**
- API client lengkap di `apps/web/src/lib/api/`:
  - `workspace-api.ts` — CRUD workspace, invitation, member, accept-invitation.
  - `board-api.ts` — CRUD board, invitation, member, permission override (`getBoardUserPermissions`, `setBoardPermissionOverride`, `removeBoardPermissionOverride`).
  - `client.ts` dilengkapi `apiPut` + `createMutationId()` (UUID v4) dipakai semua mutation; DELETE mendukung body JSON.
- Svelte stores baru: `board-store.ts`, `permission-store.ts` (memoize `GET /permissions/effective` per konteks), `toast-store.ts` (`ToastHost`). `workspace-store.ts` diperluas dengan mutation CRUD, member, invitation, dan helper `ensureBoardsLoaded` kompat Tahap 9. `session-store.ts` menambah `refresh()` untuk memperbarui `visible_workspaces`/`visible_boards` setelah create/archive/delete.
- Permission labels Bahasa Indonesia + kelompok izin: `apps/web/src/lib/permissions/permission-labels.ts` (izin workspace/board/list/card/comment/attachment/media/chat/routing/list-preference, plus `BOARD_PERMISSION_GROUPS` untuk editor).
- Komponen umum baru: `Modal`, `ConfirmDialog`, `TextInput`, `TextArea`, `Select`, `Toggle`, `Checkbox`, `Tabs`, `DropdownMenu`, `Table`, `FormField`, `ToastHost`, `PermissionHint`.
- Komponen workspace: `CreateWorkspaceModal`, `EditWorkspaceModal`, `WorkspaceSettingsPanel` (tab Umum/Anggota/Undangan/Bahaya), `WorkspaceMembersPanel`, `WorkspaceInvitationsPanel`, `InviteWorkspaceMemberModal`, `WorkspaceMemberRoleSelect`, `WorkspaceAccessScopeSelect`, `WorkspaceDangerZone`. Tamu Terbatas terkunci ke cakupan akses `assigned_boards_only` di UI.
- Komponen board: `CreateBoardModal`, `EditBoardModal`, `BoardSettingsPanel` (tab Umum/Anggota/Undangan/Izin/Bahaya), `BoardMembersPanel`, `BoardInvitationsPanel`, `InviteBoardMemberModal`, `BoardMemberRoleSelect`, `BoardVisibilityBadge`, `BoardVisibilitySelect`, `BoardPermissionEditor` + `BoardPermissionGrid` (7 kelompok izin dengan segmented control "Ikuti Peran / Izinkan / Tolak"), `BoardDangerZone`.
- Routes diperbarui:
  - `/app` — tombol **Buat Ruang Kerja** aktif untuk Akun Master, empty state diperkaya.
  - `/app/workspaces/:workspaceId` — tab Papan + Pengaturan, tombol **Buat Papan** hanya untuk user dengan `workspace.create_board`, grid papan dengan `BoardVisibilityBadge`.
  - `/app/workspaces/:workspaceId/boards/:boardId` — tab Ringkasan + Pengaturan, header ubah papan, placeholder Kanban tetap di tab Ringkasan.
  - `/accept-invitation` — login-based flow: memanggil `sessionStore.bootstrap()` dan menampilkan jumlah undangan yang diklaim.
  - `/app/+layout.svelte` memasang `ToastHost` global.
- `docs/tahap-10-workspace-board-member-invite-ui.md` — laporan 20 bab.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle sukses.
- `npm run test:worker` → 168/168 tests pass.
- Secret sweep + user-facing English sweep bersih.

**Belum boleh:**
- Kanban list/card CRUD + drag-and-drop (Tahap 11).
- Media upload, R2, ImgBB, ImageKit runtime (Tahap 14).
- Realtime subscribe (Tahap 12).
- Cron backup/purge (Tahap 15).
- Chat room + Telegram sender runtime.

---

## Tahap 11 — Kanban MVP Optimistic UI ⭐ MVP

**Tujuan:** Halaman papan dengan list, card, drag-and-drop optimistic. MVP aplikasi.

**Status:** ✅ Selesai.

**Output (selesai):**
- Utility posisi fractional `packages/shared/src/position.ts` (getInitialPosition, getPositionAfter/Before/Between, sortByPosition, rebalancePositions, computePositionForIndex) — tidak memakai library eksternal. Barrel export diperbarui.
- Validators Tahap 11 di `packages/shared/src/validators/kanban.ts`: validateCreateListInput, validateUpdateListInput, validateMoveListInput, validateListLifecycleInput, validateListPreferenceInput, validateCreateCardInput, validateUpdateCardInput, validateMoveCardInput, validateCardLifecycleInput.
- Role matrix ditambah `list.preference.update_own` untuk semua board role aktif.
- Backend Worker: `apps/worker/src/kanban/{list-service,card-service,kanban-service,position-service,kanban-idempotency}.ts` plus routes `routes/lists.ts`, `routes/cards.ts`, `routes/kanban.ts`. Setiap mutation menulis activity_logs + realtime_outbox dalam `db.batch([...])` dan melalui idempotency helper Tahap 7.
- Endpoint baru: `GET /boards/:id/kanban` (snapshot), `GET/POST /boards/:id/lists`, `PATCH /lists/:id`, `PATCH /lists/:id/position`, `POST /lists/:id/archive|restore`, `DELETE /lists/:id`, `PATCH /lists/:id/preferences`, `GET/POST /lists/:id/cards`, `GET/PATCH /cards/:id`, `PATCH /cards/:id/move`, `POST /cards/:id/archive|restore`, `DELETE /cards/:id`.
- Backend tests: 31 tes baru (position 10, validators 13, static guards 8) → total 199/199 pass.
- Frontend API client di `apps/web/src/lib/api/board-api.ts`: getKanban, createList, updateList, moveList, archive/restore/deleteList, updateListPreference, listCardsByList, createCard, getCard, updateCard, moveCard, archive/restore/deleteCard.
- Kanban store `apps/web/src/lib/stores/kanban-store.ts` dengan pola withOptimistic (snapshot + rollback + refetch on 409 + reload permission on 403).
- Dependency baru: `svelte-dnd-action@0.9.52` (satu-satunya tambahan Tahap 11).
- Komponen Kanban di `apps/web/src/lib/components/kanban/`: KanbanBoard, KanbanList, KanbanCard, AddListComposer, AddCardComposer, ListActionsMenu, CardActionsMenu, EditCardModal, KanbanSkeleton, KanbanEmptyState, KanbanConflictNotice. Drag-and-drop list + card via svelte-dnd-action, tanpa spinner saat movement.
- Halaman papan `/app/workspaces/[workspaceId]/boards/[boardId]/+page.svelte` memakai KanbanBoard menggantikan placeholder Tahap 10; tab Pengaturan tetap seperti Tahap 10.
- `docs/tahap-11-kanban-mvp-optimistic-ui.md` — laporan 20 bab.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~355 KiB / gz ~60 KiB.
- `npm run test:worker` → 199/199 tests pass.

**Belum boleh:**
- Firebase RTDB publisher/subscriber (Tahap 12).
- Realtime subscribe di frontend (Tahap 12).
- Komentar kartu penuh / attachment upload (Tahap 13/14).
- Media upload runtime (Tahap 14).
- Cron backup/purge (Tahap 15).
- Move list/card lintas papan (dokumentasikan, ditunda).

---

## Tahap 12 — Realtime Event Envelope dan Outbox

**Tujuan:** Aktifkan realtime sync via Firebase RTDB dengan outbox pattern.

**Status:** ✅ Selesai.

**Output (selesai):**
- Shared types canonical `packages/shared/src/realtime.ts`: `RealtimeEventEnvelope` (schema_version=1, unix millis), enum `RealtimeEntityType`, `RealtimeAction`, `RealtimePublishStatus`, `RealtimeConnectionStatus`, `RealtimeApplyResult`, plus `isRealtimeEventEnvelope`, `validateRealtimeEventEnvelope`, `isKanbanRealtimeEvent`, `isOwnMutationEvent`. File lama `types/realtime.ts` hanya menyisakan tipe row D1.
- Worker publisher:
  - `apps/worker/src/realtime/firebase-service-account.ts` (OAuth2 JWT via `jose`, cache access token).
  - `apps/worker/src/realtime/firebase-rtdb-client.ts` (`buildRtdbPaths`, PUT idempotent `/events/workspaces|boards/.../{event_id}.json`).
  - `apps/worker/src/realtime/event-envelope.ts` (parse + klasifikasi error permanent/transient).
  - `apps/worker/src/realtime/outbox-publisher.ts` (`publishPendingRealtimeOutbox` + retry ringan, summary published/failed/skipped).
  - `apps/worker/src/realtime/realtime-retry.ts` (`runRealtimePublisherOnce` untuk cron Tahap 15).
  - `apps/worker/src/routes/realtime.ts` (`POST /internal/realtime/publish` dilindungi header `X-Realtime-Publisher-Secret`).
- Frontend subscriber:
  - `apps/web/src/lib/firebase/realtime.ts` — `subscribeToBoardEvents`, `subscribeToWorkspaceEvents`, connection status via `/.info/connected`. No client writes.
  - `apps/web/src/lib/stores/kanban-realtime-apply.ts` — fungsi murni `applyRemoteEnvelope` menangani list/card created/updated/moved/archived/restored/deleted dengan dedupe + own-mutation + stale-revision + needs-refetch.
  - `apps/web/src/lib/stores/realtime-store.ts` — connection status, start/stop subscription per board + workspace, event forwarding ke kanbanStore, event workspace/board memicu `sessionStore.refresh()`.
  - `apps/web/src/lib/stores/kanban-store.ts` diperluas: `registerLocalMutation`, `acknowledgeMutation`, `applyRemoteEvent`, `refetchBecauseOfRealtimeConflict`, `processedEventIds` + `knownMutationIds` dengan TTL sederhana.
  - `apps/web/src/lib/components/common/RealtimeStatusBadge.svelte` memperlihatkan status koneksi Bahasa Indonesia (Terhubung / Menghubungkan ulang / Koneksi realtime terputus / Realtime bermasalah).
  - Halaman papan mulai `realtimeStore.startBoardRealtime({ workspaceId, boardId })` dan melakukan `stopAll()` pada `onDestroy`.
- `.env.example` ditambah: `FIREBASE_DATABASE_URL`, `REALTIME_PUBLISHER_SECRET`, `REALTIME_PUBLISHER_ENABLED`, `REALTIME_PUBLISH_BATCH_SIZE`, `REALTIME_MAX_ATTEMPTS`.
- `docs/tahap-12-realtime-event-envelope-outbox.md` — laporan 21 bab.
- `docs/firebase-rtdb-rules-draft.json` — draft rules (read broad-auth untuk MVP, write = false, validate field minimum; hardening Tahap 16).

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle sukses.
- `npm run test:worker` → 230/230 tests pass (31 baru: envelope 9, publisher 6, path 3, static 5, apply 7, plus baseline 199).

**Belum boleh:**
- Mengganti Firebase RTDB menjadi database utama.
- Menulis state papan/list/card sebagai source of truth di RTDB.
- Refetch ping kosong.
- Media upload (Tahap 14), cron backup/purge penuh (Tahap 15), Command Center (Tahap 13).

---

## Tahap 13 — Activity Log dan Command Center

**Tujuan:** UI activity log + Command Center (Cmd+K) untuk navigasi dan quick action, plus komentar kartu teks-dasar yang memanfaatkan fondasi activity log + realtime outbox Tahap 12.

**Status:** ✅ Selesai.

**Output (selesai):**
- Validator baru di `packages/shared`: `validators/activity.ts` (`validateActivityQuery`), `validators/command.ts` (`validateCommandSearchQuery`), `validators/comment.ts` (`validateCreateCommentInput`, `validateUpdateCommentInput`, `validateDeleteCommentInput` + `COMMENT_BODY_MAX = 5000`). Barrel `index.ts` diperbarui.
- Worker activity module di `apps/worker/src/activity/`:
  - `activity-visibility-service.ts` — `ActivityViewerContext` + `allowedVisibilityScopes` + `allowedCategories` + `shouldExposeSnapshotJson`.
  - `activity-format-service.ts` — `sanitizeDeepLink` (hanya relatif `/app/...`), `toActivityLogItem`, tipe `RawActivityRow`, `ActivityLogItem`.
  - `activity-query-service.ts` — `queryActivity` dengan klausa visibility + filter + cursor base64 (`btoa`/`atob`) dan `LIKE ? ESCAPE '\\'`.
  - `activity-context.ts` — helper `buildViewerContextForWorkspace` dan `buildViewerContextForBoard`.
- Worker command module di `apps/worker/src/command/`:
  - `command-types.ts` — `CommandResultType`, `CommandResultItem`, `CommandResultGroup`, `CommandSearchResponse`.
  - `command-search-service.ts` — pencarian ruang kerja / papan / daftar / kartu / anggota memakai `getVisibleWorkspaces` + `getVisibleBoards`. Prepared statement dengan `board_id IN (?,?,…)` dan `LIKE ? ESCAPE '\\'`. Aksi cepat read-only: Buka Beranda, Buka Ruang Kerja Aktif.
- Worker comment module di `apps/worker/src/comments/`:
  - `comment-idempotency.ts` — re-export helper idempotency Tahap 7.
  - `comment-service.ts` — `listCardComments`, `createComment`, `updateComment`, `softDeleteComment`. Setiap mutasi memakai `db.batch([mutation, activity_logs insert, realtime_outbox insert])` dengan envelope `entity_type='comment'`.
- Routes baru dimount di `apps/worker/src/index.ts`:
  - `workspaceActivityRoutes` (`GET /workspaces/:workspaceId/activity`).
  - `boardActivityRoutes` (`GET /boards/:boardId/activity`).
  - `cardActivityRoutes` (`GET /cards/:cardId/activity`).
  - `cardCommentsRoutes` (`GET` + `POST /cards/:cardId/comments`).
  - `commentRoutes` (`PATCH` + `DELETE /comments/:commentId`).
  - `commandCenterRoutes` (`GET /command-center/search`).
- Unit test tambahan (33 kasus baru → total **263/263 tests pass**): `comment-validators.test.ts` (11), `activity-visibility.test.ts` (6), `activity-query-service.test.ts` (3), `activity-routes-static.test.ts` (4), `comment-routes-static.test.ts` (7), `command-routes-static.test.ts` (5).
- Frontend API di `apps/web/src/lib/api/`:
  - `activity-api.ts` — `getWorkspaceActivity`, `getBoardActivity`, `getCardActivity`.
  - `command-api.ts` — `searchCommandCenter`.
  - `comment-api.ts` — `listCardComments`, `createCardComment`, `updateComment`, `deleteComment`.
- Frontend stores di `apps/web/src/lib/stores/`:
  - `activity-store.ts` — per-scope timeline, load + loadMore + refresh + setFilters.
  - `command-store.ts` — isOpen, query, results, selectedIndex, context; debounce 150 ms; keyboard navigation helpers.
  - `comment-store.ts` — cache per kartu + `applyRealtimeCommentEvent`.
  - `realtime-store.ts` diperluas: event `comment` diteruskan ke `commentStore` + `activityStore.refresh` dipanggil.
- Frontend components:
  - `apps/web/src/lib/utils/deep-link.ts` — `sanitizeDeepLink` + `isValidDeepLink`.
  - `apps/web/src/lib/permissions/activity-labels.ts` — label Bahasa Indonesia untuk kategori + tipe entitas.
  - `apps/web/src/lib/components/activity/` — `ActivityTimeline.svelte`, `ActivityItem.svelte`, `ActivityFilters.svelte`, `ActivityEmptyState.svelte`, `ActivitySkeleton.svelte`, `ActivityIcon.svelte`.
  - `apps/web/src/lib/components/command/` — `CommandCenter.svelte` (global `Cmd/Ctrl+K`), `CommandSearchInput.svelte`, `CommandResultGroup.svelte`, `CommandResultItem.svelte`, `CommandEmptyState.svelte`, `CommandShortcutHint.svelte`.
  - `apps/web/src/lib/components/comments/` — `CardCommentsPanel.svelte`, `CommentItem.svelte`, `CommentComposer.svelte`, `CommentActionsMenu.svelte`.
- Integrasi layout:
  - `Topbar.svelte` mendapat tombol "Pusat Perintah" (desktop dengan hint `⌘K` / `Ctrl+K`, mobile sebagai tombol ikon) yang memanggil `commandStore.open(commandContext)`.
  - `AppShell.svelte` meneruskan `commandContext={ workspaceId, boardId }` dari route aktif.
  - `/app/+layout.svelte` memasang `<CommandCenter />` global di bawah `ToastHost`.
- Halaman papan `/app/workspaces/[workspaceId]/boards/[boardId]` mendapat tab `Ringkasan / Riwayat Aktivitas / Pengaturan`, plus pembaca parameter URL `?card=<id>` yang merender `EditCardModal` dan `CardCommentsPanel` secara berdampingan.
- Halaman ruang kerja `/app/workspaces/[workspaceId]` mendapat tab `Papan / Riwayat Aktivitas / Pengaturan`.
- `docs/tahap-13-activity-log-command-center.md` — laporan 19 bab.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~421 KiB / gzip ~73 KiB.
- `npm run test:worker` → 263/263 tests pass.
- Secret scan + sweep user-facing Bahasa Indonesia bersih.

**Belum boleh:**
- Media upload, R2, ImgBB, ImageKit runtime (Tahap 14).
- Cron backup / purge (Tahap 15).
- RTDB rules hardening penuh (Tahap 16).
- Aksi destructive dari Pusat Perintah (hapus / arsipkan / cabut undangan).
- Notifikasi email / Telegram untuk komentar baru.
- Komentar non-teks (lampiran, reaksi, thread).

---

## Tahap 14 — Media Upload ImgBB dan ImageKit Fallback

**Tujuan:** Aktifkan upload lampiran kartu dengan Cloudflare R2 sebagai staging sementara, ImgBB sebagai canonical URL utama, ImageKit sebagai fallback, retry 3x per hari sampai 7 hari, dan UI panel lampiran di kartu.

**Status:** ✅ Selesai.

**Output (selesai):**
- Binding R2 `MEDIA_BUCKET` ditambahkan di `apps/worker/wrangler.toml` (bucket dev `new-trello-media-dev`).
- `apps/worker/src/env.ts` mengekspos `MEDIA_BUCKET`, plus env tambahan `IMGBB_UPLOAD_URL`, `IMAGEKIT_UPLOAD_URL`, `MEDIA_PROCESSOR_SECRET`, `MEDIA_PROVIDER_PRIMARY`, `MEDIA_PROVIDER_FALLBACK`, `MEDIA_MAX_FILE_SIZE_BYTES`, `MEDIA_ALLOWED_MIME_TYPES`.
- Validator shared baru `packages/shared/src/validators/attachment.ts` — `validateCreateAttachmentMetadata`, `validateDeleteAttachmentInput`, `validateMediaProcessRequest`, plus helper `sanitizeAttachmentFilename`, `validateAttachmentMimeType`, `validateAttachmentSize`, konstanta `ATTACHMENT_MAX_SIZE_BYTES`, `ATTACHMENT_ALLOWED_MIME_TYPES`, `ATTACHMENT_BLOCKED_EXTENSIONS`.
- Modul Worker media di `apps/worker/src/media/`:
  - `media-types.ts` — tipe `AttachmentRow`, `AttachmentView`, `ProviderUploadResult`, `ProviderUploadError`.
  - `media-validation.ts` — `loadMediaConfig(env)`, `normalizeMultipartInputs`, `looksLikeDeclaredImage` (magic bytes).
  - `r2-storage-service.ts` — `buildAttachmentObjectKey`, `putAttachmentObject`, `getAttachmentObject`, `deleteAttachmentObject` dengan sanitasi path.
  - `imgbb-service.ts` — `uploadToImgBB` dengan timeout 20 detik dan klasifikasi retryable.
  - `imagekit-service.ts` — `uploadToImageKit` dengan HTTP Basic + private key (Worker Secret only).
  - `media-job-service.ts` — `buildEnqueueJobStatement`, `markJobRunning/Success/Failure`, `computeNextRetryState` (3x/hari × 7 hari), `loadPendingJobs`.
  - `attachment-service.ts` — `listAttachmentsForCard`, `getAttachmentRow`, `toAttachmentView`, `buildInsertAttachmentStatement`, `applyCanonicalUpdate`, `markR2Deleted`, `markUploadFailure`, `softDeleteAttachment`.
  - `media-upload-service.ts` — `storeAndQueueAttachment` (validasi + R2 put + `db.batch(insert attachments, insert attachment_provider_assets, enqueue job, activity_logs, realtime_outbox)`).
  - `media-retry-service.ts` — `runMediaProcessor` untuk endpoint internal.
  - `media-idempotency.ts` — re-export helper Tahap 7.
- Route baru di `apps/worker/src/routes/`:
  - `attachments.ts` → `GET /cards/:cardId/attachments`, `POST /cards/:cardId/attachments` (multipart), `GET /attachments/:id`, `GET /attachments/:id/file` (proxy R2 ter-autentikasi), `DELETE /attachments/:id` (soft delete).
  - `media.ts` → `POST /internal/media/process` (dilindungi `X-Media-Processor-Secret`).
- `apps/worker/src/index.ts` mount semua route baru.
- Frontend API `apps/web/src/lib/api/media-api.ts` + `apiUpload` / `buildAbsoluteApiUrl` helper baru di `client.ts`.
- Svelte store `apps/web/src/lib/stores/media-store.ts` — load / upload (optimistic dengan `URL.createObjectURL`) / delete / `applyRealtimeAttachmentEvent`.
- `realtime-store.ts` meneruskan event `attachment` ke `mediaStore`.
- Komponen UI `apps/web/src/lib/components/media/`: `AttachmentPanel.svelte`, `AttachmentUploader.svelte`, `CameraCaptureButton.svelte`, `FilePickerButton.svelte`, `AttachmentGrid.svelte`, `AttachmentItem.svelte`, `AttachmentPreview.svelte`, `AttachmentLightbox.svelte`, `AttachmentStatusBadge.svelte`, `AttachmentActionsMenu.svelte`.
- Utility `apps/web/src/lib/utils/format-bytes.ts`.
- Halaman papan `/app/workspaces/[workspaceId]/boards/[boardId]` merender `AttachmentPanel` di samping `CardCommentsPanel` saat URL memiliki `?card=<id>`.
- `.env.example` diperbarui dengan placeholder lengkap Tahap 14; tidak ada key asli.
- `docs/tahap-14-media-upload-imgbb-imagekit.md` — laporan 20 bab.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~475 KiB / gzip ~85 KiB.
- `npm run test:worker` → 303/303 tests pass.
- Secret scan + sweep user-facing Bahasa Indonesia bersih.

**Belum boleh:**
- Cron trigger otomatis untuk retry / delete R2 (Tahap 15).
- Telegram photo send runtime (Tahap 15).
- Runtime chat room penuh (post-MVP).
- Hardening RTDB rules (Tahap 16).
- OCR / transcoding / AI pipeline.
- Attachment di komentar kartu.
- Upload non-image (PDF, dokumen) — ditunda pasca MVP.

---

## Tahap 15 — Cron Backup, Google Sheets Export, dan Data Retention

**Tujuan:** Mengotomasi realtime publisher + media processor via Cloudflare Cron, mengaktifkan backup bulanan D1 → Google Apps Script Web App → Google Sheets, menjalankan purge yang hanya berjalan setelah backup sukses, dan mengirim notifikasi operasional ke Telegram.

**Status:** ✅ Selesai.

**Output (selesai):**
- `apps/worker/src/index.ts` mengekspor `{ fetch, scheduled }` dan meneruskan event ke `handleScheduled` dari `apps/worker/src/cron/cron-dispatcher.ts`.
- `apps/worker/wrangler.toml` menambahkan `[triggers] crons = ["*/5 * * * *", "0 18 1 * *", "0 19 * * *", "30 19 * * *"]` dan mempertahankan binding R2 / D1 existing.
- `apps/worker/src/env.ts` menambah flag `CRON_ENABLED`, `CRON_REALTIME_PUBLISHER_ENABLED`, `CRON_MEDIA_PROCESSOR_ENABLED`, `CRON_BACKUP_ENABLED`, `CRON_PURGE_ENABLED`, `CRON_TELEGRAM_NOTIFICATIONS_ENABLED`, `INTERNAL_JOB_SECRET`, `TELEGRAM_NOTIFICATIONS_ENABLED`.
- Modul cron baru di `apps/worker/src/cron/`:
  - `cron-types.ts` — enum job + mapping ke `cron_job_runs.job_type`.
  - `cron-log-service.ts` — `recordCronStart/Finish` dengan metadata JSON.
  - `cron-dispatcher.ts` — pemetaan ekspresi → job + try/catch + Telegram on failure.
  - `media-cron-job.ts` — pembungkus `runMediaProcessor` + notifikasi `media.failed_summary`.
  - `realtime-publisher-cron-job.ts` — pembungkus `publishPendingRealtimeOutbox` + notifikasi `realtime.error_summary`.
  - `cleanup-job.ts` — pembersih `idempotency_keys` kedaluwarsa + `cron_job_runs` tua (7 hari).
- Modul backup baru di `apps/worker/src/backup/`:
  - `backup-types.ts`, `backup-checksum.ts`, `backup-month-service.ts`, `backup-query-service.ts`, `backup-payload-service.ts`, `backup-gas-client.ts`, `backup-run-service.ts`, `backup-job.ts`.
  - Backup D1 memakai prepared statement dan sha256 untuk integritas payload.
  - Row hasil SELECT ditandai `backup_status='backed_up'` setelah GAS sukses.
- Modul purge baru di `apps/worker/src/purge/`:
  - `purge-types.ts`, `purge-safety-service.ts`, `purge-query-service.ts`, `purge-run-service.ts`, `purge-job.ts`.
  - Whitelist tabel (`activity_logs`, `realtime_outbox`, `notifications`, `telegram_notification_logs`) dan asserter yang menolak purge untuk current-state.
- Modul notifikasi di `apps/worker/src/notifications/`:
  - `telegram-service.ts` — `sendTelegramMessage` dengan timeout 15s, tanpa mencetak bot token.
  - `operational-telegram-service.ts` — `sendOperationalNotification` yang menulis `telegram_notification_logs`.
  - `notification-message-templates.ts` — template Bahasa Indonesia untuk backup/purge/media/realtime/cron.
- Rute baru `apps/worker/src/routes/internal-jobs.ts` — `POST /internal/jobs/run` dilindungi header `X-Internal-Job-Secret`, mendukung job `realtime`, `media`, `backup`, `backup_retry`, `purge`, `cleanup`, `all`.
- Template GAS `scripts/google-apps-script/backup-webapp.gs` — production-ready, memakai Script Properties untuk secret + spreadsheet id, constant-time compare, response JSON sesuai kontrak Tahap 4.
- Dokumentasi:
  - `docs/tahap-15-cron-backup-purge-telegram.md` — 20 bab.
  - `docs/google-apps-script-backup-webapp.md` — langkah deploy, troubleshooting, keamanan.
- `.env.example` diperbarui dengan placeholder `CRON_*`, `INTERNAL_JOB_SECRET`.
- 38 unit tests baru → total **341/341 tests pass** (cron dispatcher, backup month, backup payload, backup GAS client, purge safety, notification templates, telegram service, internal jobs route static).

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~529 KiB / gzip ~95 KiB dengan triggers aktif.
- `npm run test:worker` → 341/341 tests pass.
- Secret scan + sweep user-facing Bahasa Indonesia bersih.

**Belum boleh:**
- Deployment final (Tahap 16).
- Hardening RTDB rules production penuh (Tahap 16).
- UI dashboard monitoring (post-MVP).
- Telegram photo routing user-facing berbasis label (post-MVP).
- Google Sheets sebagai database utama.
- Purge tabel current-state berdasarkan umur.
- Publisher RTDB langsung dari frontend.

---

## Tahap 16 — Testing, Security Review, dan Deployment

**Tujuan:** Menutup roadmap dengan keputusan deployment final, hardening security (RTDB rules produksi, header keamanan, rate limit ringan, dedupe Telegram), verifikasi backup + cleanup akurat, plus dokumentasi runbook dan release notes v1.0.0.

**Status:** ✅ Selesai.

**Output (selesai):**
- Keputusan deployment final didokumentasikan: Cloudflare Pages (frontend) + Cloudflare Workers (backend) + D1 + R2 + Firebase Auth + Firebase RTDB + Google Sheets via Apps Script + Telegram.
- `apps/worker/src/http/security-headers.ts` — middleware menambahkan `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, default `Cache-Control: no-store`. Dimount global di `apps/worker/src/index.ts`.
- `apps/worker/src/http/rate-limit.ts` — soft guard per isolate untuk `POST /auth/session` (20/menit IP), `POST /internal/jobs/*` (10/menit IP), upload lampiran `POST /cards/:id/attachments` (30/menit IP). Pesan 429 berbahasa Indonesia + header `Retry-After`.
- `apps/worker/src/realtime/realtime-access-index-service.ts` — builder index `/access/workspaces/...` dan `/access/boards/...` dari D1 membership (workspace_members aktif + board_members aktif + fallback full_workspace non-private). Endpoint internal `POST /internal/realtime/sync-access-index` (header `X-Internal-Job-Secret`).
- `docs/firebase-rtdb-rules-production.json` — rules produksi: client `.write = false` di semua path, read `/events/...` hanya bila `/access/{kind}/{id}/{uid} === true`, `/access` tidak terbaca/tertulis klien.
- `apps/web/static/_headers` — Cloudflare Pages headers: HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Permissions-Policy`, cache untuk asset immutable, MIME manifest PWA.
- `apps/worker/src/backup/backup-job.ts` + `backup-run-service.ts` — backup verifikasi: row count per-tabel dari respons GAS dibandingkan dengan yang dikirim; `backup_verified` diset 1/0 sesuai hasil.
- `apps/worker/src/purge/purge-job.ts` — membaca `PURGE_REQUIRE_BACKUP_VERIFIED` (default "true") dan meneruskan ke `findSuccessfulBackupRunForMonth`. Purge hanya jalan kalau `backup_verified=1` secara default.
- `apps/worker/src/notifications/operational-telegram-service.ts` — dedupe Telegram 10 menit (env `TELEGRAM_DEDUPE_WINDOW_SECONDS`). `backup.failed_final` selalu dikirim meski ada log sebelumnya.
- `apps/worker/src/cron/cleanup-job.ts` — menghitung `COUNT(*)` sebelum `DELETE` agar ringkasan `idempotency_deleted`, `cron_runs_deleted`, `telegram_logs_deleted` akurat. Membersihkan telegram_notification_logs lama yang sudah dibackup.
- `apps/worker/src/env.ts` + `.env.example` — tambah `TELEGRAM_DEDUPE_WINDOW_SECONDS`, `PURGE_REQUIRE_BACKUP_VERIFIED`.
- 10 unit test baru → total **351/351 worker tests pass**: rate limit (2), cleanup-job akurat (2), access index builder + syncer (3), telegram dedupe (3).
- Dokumentasi:
  - `docs/tahap-16-production-readiness.md` — 23 bab.
  - `docs/production-runbook.md` — deploy, verifikasi, rollback, rotasi secret, restore, incident checklist.
  - `docs/release-notes-v1.0.0.md` — highlights, batasan, known issues, setup, security, operational notes.
- README dan roadmap diperbarui; roadmap utama 1–16 ✅ selesai.

**Validasi:**
- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~540 KiB / gzip ~98 KiB (triggers aktif).
- `npm run test:worker` → 351/351 tests pass.
- Secret scan + sweep user-facing Bahasa Indonesia bersih.

**Belum boleh / Next optional:**
- UI polish + QA manual mobile.
- CI/CD GitHub Actions (`typecheck`, `test`, `build`).
- Auto-sync access index RTDB saat mutation membership.
- Slack-like chat room runtime penuh.
- Telegram photo routing berdasarkan label user-facing.
- CSP frontend lebih ketat (saat ini longgar agar Firebase Auth popup lancar).
- Advanced analytics dashboard.
- Mobile native app.

---

## Aturan Antar-Tahap

1. **Selesaikan tahap sebelum lanjut.** Setiap tahap wajib punya laporan tertulis sebelum dianggap selesai.
2. **Jangan skip tahap.** Bahkan jika terlihat bisa digabung.
3. **Jangan kerjakan fitur tahap lebih awal.** Contoh: jangan bikin UI Kanban di Tahap 9 karena "tanggung".
4. **Jika ada blocker**, tulis di laporan tahap. Jangan pindah ke tahap berikut dengan blocker belum selesai.
5. **Review sebelum lanjut.** Laporan tahap harus dibaca dan disetujui.
