# Tahap 10 — Workspace, Board, Member, Invite, dan Permission Management UI

> Laporan teknis penyelesaian Tahap 10. Scope: UI manajemen yang memakai backend Tahap 7 (workspace) dan Tahap 8 (board). Tidak membangun Kanban, drag-and-drop, media upload runtime, atau integrasi lainnya — itu wewenang tahap 11+.

## 1. Ringkasan Tahap 10

Tahap 10 menyalakan tombol-tombol manajemen yang sudah lama kosong di frontend:

- Akun Master kini bisa membuat ruang kerja langsung dari dasbor.
- Anggota dengan izin `workspace.update`, `workspace.invite_member`, `workspace.manage_roles`, `workspace.remove_member`, dan `workspace.delete` mendapat akses UI yang sesuai.
- Semua operasi Board Tahap 8 — buat, ubah, arsip, pulihkan, hapus, undang, kelola anggota, atur override izin — tersedia di panel pengaturan papan.
- Editor override izin menampilkan 7 kelompok izin (papan, daftar, kartu, komentar, lampiran, media, obrolan) dengan kontrol segmented "Ikuti Peran / Izinkan / Tolak".
- Sistem toast + confirm dialog sederhana memberi umpan balik aksi dalam Bahasa Indonesia.
- Frontend menghormati hasil `GET /permissions/effective` untuk menyembunyikan tombol/tab; backend tetap sumber keamanan final.

Tahap 10 **tidak** membangun: list/card CRUD, drag-and-drop, card drawer, realtime subscription, media upload runtime, R2/ImgBB/ImageKit/Telegram/chat runtime, cron backup/purge. Itu tetap wewenang Tahap 11+.

## 2. UI yang Dibangun

| Area | Halaman / Komponen | Kemampuan |
| --- | --- | --- |
| Dasbor | `/app` + `CreateWorkspaceModal` | Buat ruang kerja bila master; pilih ruang kerja untuk dibuka. |
| Ruang kerja | `/app/workspaces/:workspaceId` + `WorkspaceSettingsPanel` | Lihat papan, buat papan, panel pengaturan dengan tab Umum, Anggota, Undangan, Bahaya. |
| Anggota ruang kerja | `WorkspaceMembersPanel` | Daftar anggota, ubah peran & cakupan akses, hapus anggota, undang anggota baru. |
| Undangan ruang kerja | `WorkspaceInvitationsPanel` | Lihat undangan pending/accepted/revoked/expired, kirim undangan, cabut yang pending. |
| Zona bahaya ruang kerja | `WorkspaceDangerZone` | Arsipkan, pulihkan, hapus ruang kerja dengan konfirmasi. |
| Papan | `/app/workspaces/:workspaceId/boards/:boardId` + `BoardSettingsPanel` | Ringkasan, edit papan, tab Anggota/Undangan/Izin/Bahaya. |
| Anggota papan | `BoardMembersPanel` | Daftar anggota, ubah peran, atur izin, hapus anggota. |
| Undangan papan | `BoardInvitationsPanel` | Undang anggota papan, lihat status, cabut yang pending. |
| Editor izin papan | `BoardPermissionEditor` + `BoardPermissionGrid` | Atur override izin per user per papan dalam kelompok akordion. |
| Zona bahaya papan | `BoardDangerZone` | Arsipkan, pulihkan, hapus papan. |
| Terima undangan | `/accept-invitation` | Flow login-based: memanggil `POST /auth/session` dan menampilkan berapa undangan yang diklaim. |

## 3. API Backend yang Dipakai

Semua dari Tahap 7 dan Tahap 8, tanpa perubahan backend:

- `GET /workspaces`, `POST /workspaces`, `GET /workspaces/:id`, `PATCH /workspaces/:id`, `POST /workspaces/:id/archive`, `POST /workspaces/:id/restore`, `DELETE /workspaces/:id`.
- `GET /workspaces/:id/members`, `PATCH /workspaces/:id/members/:userId`, `DELETE /workspaces/:id/members/:userId`.
- `GET /workspaces/:id/invitations`, `POST /workspaces/:id/invitations`, `POST /workspaces/:id/invitations/:invId/revoke`.
- `POST /invitations/workspace/:invId/accept`.
- `GET /workspaces/:id/boards`, `POST /workspaces/:id/boards`.
- `GET /boards/:id`, `PATCH /boards/:id`, `POST /boards/:id/archive`, `POST /boards/:id/restore`, `DELETE /boards/:id`.
- `GET /boards/:id/members`, `PATCH /boards/:id/members/:userId`, `DELETE /boards/:id/members/:userId`.
- `GET /boards/:id/invitations`, `POST /boards/:id/invitations`, `POST /boards/:id/invitations/:invId/revoke`.
- `POST /invitations/board/:invId/accept`.
- `GET /boards/:id/permissions/:userId`, `PUT /boards/:id/permissions/:userId/:key`, `DELETE /boards/:id/permissions/:userId/:key`.
- `GET /permissions/effective` (Tahap 6).

Setiap mutation mengirim `mutation_id` UUID v4 yang digenerate di frontend; DELETE membawa body JSON (`mutation_id`, `expected_revision` bila relevan).

## 4. Create Workspace UI

- Trigger: tombol **Buat Ruang Kerja** di `/app` (hanya tampil jika `session.can_create_workspace = true`).
- Komponen: `CreateWorkspaceModal.svelte`.
- Submit:
  1. Frontend generate `id` dan `mutation_id` dengan `createMutationId()`.
  2. `POST /workspaces`.
  3. `sessionStore.refresh()` agar sidebar memuat ruang kerja baru.
  4. Redirect ke `/app/workspaces/:newId`.
- Pesan sukses: *"Ruang kerja berhasil dibuat."*
- Pesan error: *"Anda belum memiliki izin untuk membuat ruang kerja."* / *"Gagal membuat ruang kerja. Silakan coba lagi."*

## 5. Workspace Settings UI

`WorkspaceSettingsPanel` memakai `Tabs` dengan 4 tab:

| Tab | Izin yang diperlukan | Komponen |
| --- | --- | --- |
| Umum | `workspace.view` (selalu untuk anggota aktif) | metadata + `EditWorkspaceModal` |
| Anggota | `workspace.view` | `WorkspaceMembersPanel` |
| Undangan | `workspace.invite_member` | `WorkspaceInvitationsPanel` |
| Bahaya | `workspace.update` atau `workspace.delete` | `WorkspaceDangerZone` |

`EditWorkspaceModal` mengirim `expected_revision` dan menampilkan pesan Bahasa Indonesia untuk `409 CONFLICT`: *"Ruang kerja sudah diperbarui oleh pengguna lain. Muat ulang data terbaru."*

## 6. Workspace Member UI

`WorkspaceMembersPanel` menampilkan:

- Avatar/inisial, nama display, email.
- Peran (Badge Bahasa Indonesia) + cakupan akses.
- Status (aktif/ditangguhkan/dihapus).
- Menu aksi (DropdownMenu) dengan opsi **Ubah peran** dan **Hapus anggota**.

Rule penting:
- `limited_guest` + cakupan akses terkunci ke `assigned_boards_only` (enforce di `WorkspaceMemberRoleSelect` + `WorkspaceAccessScopeSelect`).
- Tidak bisa hapus `owner` (disabled di menu).
- Tampilan desktop = tabel, tampilan mobile = kartu stacked.

## 7. Workspace Invitation UI

`WorkspaceInvitationsPanel` + `InviteWorkspaceMemberModal`:

- Field: email, peran, cakupan akses, masa berlaku (3/7/14/30 hari).
- Validasi email sisi frontend dengan regex minimal; backend tetap validasi ulang.
- Saat `role === 'limited_guest'`, cakupan akses otomatis terkunci.
- List undangan menampilkan status Bahasa Indonesia (Menunggu, Diterima, Dicabut, Kedaluwarsa) dengan warna berbeda.
- Tombol **Cabut** hanya muncul untuk status `pending`.

## 8. Create Board UI

- Trigger: tombol **Buat Papan** di `/app/workspaces/:workspaceId` (hanya tampil jika `permissions['workspace.create_board'] === true`).
- Komponen: `CreateBoardModal.svelte`.
- Submit:
  1. Frontend generate `id` dan `mutation_id`.
  2. `POST /workspaces/:workspaceId/boards` dengan `name`, `description`, `visibility`, `position: null`.
  3. `sessionStore.refresh()`.
  4. Redirect ke halaman papan baru.
- Pesan error: *"Anda tidak memiliki izin untuk membuat papan."* / *"Gagal membuat papan. Silakan coba lagi."*

## 9. Board Settings UI

`BoardSettingsPanel` dengan 4 tab:

| Tab | Izin | Komponen |
| --- | --- | --- |
| Umum | `board.view` | metadata + tombol Ubah Papan (`EditBoardModal`) |
| Anggota | `board.view` | `BoardMembersPanel` |
| Undangan | `board.invite_member` | `BoardInvitationsPanel` |
| Bahaya | `board.archive` / `board.restore` / `board.delete` | `BoardDangerZone` |

Halaman `/app/workspaces/:ws/boards/:boardId` sendiri punya tab Ringkasan (placeholder Kanban) dan Pengaturan (`BoardSettingsPanel`). Placeholder tetap berbunyi: *"Kanban akan tersedia pada tahap berikutnya."*

## 10. Board Member UI

`BoardMembersPanel`:

- Daftar anggota papan (tabel desktop / kartu mobile).
- Dropdown aksi menampilkan **Ubah peran**, **Atur izin**, **Hapus dari papan** jika user punya `board.manage_roles`.
- **Atur izin** membuka modal lebar berisi `BoardPermissionEditor`.
- Peran diatur lewat `BoardMemberRoleSelect` dengan label Bahasa Indonesia (Admin Papan, Manajer, Editor, Komentator, Pembaca, Klien Eksternal).

## 11. Board Invitation UI

`BoardInvitationsPanel` + `InviteBoardMemberModal`:

- Field: email, peran papan, masa berlaku.
- `permissions_json` kustom tetap `null` di UI Tahap 10 dengan keterangan jelas: *"Izin khusus per undangan akan tersedia melalui editor izin papan setelah undangan diterima."*
- Status dan aksi cabut serupa dengan workspace invitation.

## 12. Board Permission Editor UI

`BoardPermissionEditor` + `BoardPermissionGrid`:

- Layout: header (nama user + peran saat ini) → banner penjelasan → akordion kelompok izin.
- Kelompok: Papan, Daftar, Kartu, Komentar, Lampiran, Media, Obrolan. Hanya izin berskop papan yang ditampilkan (ikut `BOARD_PERMISSION_GROUPS` di `permission-labels.ts`).
- Setiap baris izin memiliki segmented control tiga opsi: **Ikuti Peran** (default), **Izinkan**, **Tolak**.
- Aksi:
  - Klik "Izinkan" / "Tolak" → `PUT /boards/:id/permissions/:userId/:key` dengan `effect`.
  - Klik "Ikuti Peran" → `DELETE /boards/:id/permissions/:userId/:key` (hapus override).
- Feedback: *"Izin papan berhasil diperbarui."* / error Bahasa Indonesia.
- Pesan banner: *"Override izin mengubah akses user hanya pada papan ini. Izin default mengikuti peran dan permission override terakhir menang."*

## 13. Effective Permission Integration

`permission-store.ts` mengelola hasil `GET /permissions/effective` per konteks `(workspaceId, boardId)`:

- `permissionStore.load({ workspaceId })` di-panggil saat halaman ruang kerja dibuka.
- `permissionStore.load({ workspaceId, boardId })` di-panggil saat halaman papan dibuka.
- `permissionSnapshotStore(ctx)` menghasilkan derived store yang memicu re-render otomatis.
- Tombol-tombol UI memeriksa `permissions['workspace.create_board']`, `permissions['board.update']`, dll. Jika false, tombol/tab disembunyikan atau diganti `PermissionHint`.

Tetap ingat: backend tetap sumber keamanan final. Frontend hiding hanya UX; Worker tetap menolak request yang melanggar.

## 14. Toast / Error Handling

`toastStore` + `ToastHost` dipasang di `/app/+layout.svelte`:

- `toastStore.success(message)` — hijau, auto-dismiss 4 detik.
- `toastStore.error(message)` — merah, auto-dismiss 5 detik.
- Dipakai di semua mutation yang sukses/gagal supaya user tidak mengira aksi tertunda.

Error pattern konsisten: `ApiClientError` → `err.friendlyMessage` (sudah Bahasa Indonesia). Fallback: *"Gagal memproses tindakan. Silakan coba lagi."*

Pesan standar:
- Sukses: *"Ruang kerja berhasil dibuat."*, *"Papan berhasil diperbarui."*, *"Undangan berhasil dibuat."*, *"Undangan papan berhasil dicabut."*, *"Izin papan berhasil diperbarui."*, dst.
- Error: *"Terjadi kesalahan. Silakan coba lagi."*, *"Akses ditolak."*, *"Sesi Anda sudah berakhir. Silakan masuk kembali."*, *"Data sudah diperbarui oleh pengguna lain. Muat ulang data terbaru."*

## 15. Accept Invitation Login-Based Flow

`/accept-invitation` tidak lagi placeholder. Alur:

1. Jika belum login → tampilkan pesan *"Masuk terlebih dahulu untuk menerima undangan."* + tombol ke `/login`.
2. Jika sudah login → panggil `sessionStore.bootstrap()` (yang memicu `POST /auth/session` dengan `claim_invitations=true`).
3. Jika ada undangan yang diklaim (`claimed_invitations.workspace + claimed_invitations.board > 0`) → tampilkan ringkasan dan tombol **Masuk ke Aplikasi**.
4. Jika tidak ada undangan aktif untuk email tersebut → tampilkan *"Tidak ada undangan aktif untuk email ini."*
5. Error → tampilkan pesan Bahasa Indonesia + tombol kembali ke `/login`.

Tidak ada implementasi token-based verification di Tahap 10. Rencana token-based link boleh ditambah di tahap maintenance tanpa breaking schema.

## 16. Responsive Behavior

- **Desktop**: tabel anggota/undangan menampilkan kolom lengkap. `Modal` berukuran `md` atau `lg` di tengah. `Tabs` mendatar.
- **Mobile**: tabel digantikan daftar kartu stacked (tetap lewat `Table.svelte` dengan fallback mobile). `Modal` bottom sheet pada breakpoint < sm. Dropdown aksi pakai menu kompak. `BoardPermissionGrid` akordion kelompok sehingga tidak menelan ruang.
- `AppShell`/`Sidebar` tetap hanya di `md` ke atas. Pada mobile, navigasi diakses lewat halaman (ruang kerja → papan → pengaturan) tanpa sidebar permanen.

## 17. Batasan Tahap 10

- Tidak ada list/card CRUD, drag-and-drop, atau Kanban UI. Halaman papan masih menampilkan placeholder di tab Ringkasan.
- Tidak ada upload lampiran, media capture, R2, ImgBB, ImageKit, Telegram sender, atau chat room runtime.
- `permissions_json` kustom saat undang papan belum diaktifkan (null). Digantikan oleh editor izin setelah undangan diterima.
- Token-based accept invitation belum ada; hanya login-based claim.
- Tidak ada implementasi realtime subscription. Store selalu refresh via API setelah mutation.
- `getWorkspace` endpoint belum membawa `role`/`access_scope` untuk user (diambil dari sesi). Detail UI memetakan ke `role ?? session.visible_workspaces.find(...)`.
- Adapter SvelteKit masih `adapter-auto` (keputusan final saat Tahap 16).

## 18. Kesiapan Tahap 11

Tahap 11 (Kanban MVP Optimistic UI) akan menambah:

- Endpoint Worker `/boards/:id/lists` dan `/boards/:id/cards` (CRUD + move).
- Svelte store drag-and-drop dengan fractional index.
- Rollback optimistic saat 4xx/5xx.
- `mutation_id` sudah dipakai konsisten sejak Tahap 10 sehingga tinggal diperluas.
- Fondasi permission store sudah siap untuk mengunci tombol "Buat Kartu" dan sejenisnya.

## 19. Validasi yang Dijalankan

- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run test:worker` → 168 tests pass.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle sukses (~302 KiB / gz ~54 KiB).
- Secret sweep: tidak ada email asli, API key, atau Telegram token di repo.
- User-facing English sweep: tidak ditemukan string English pada teks UI terlihat.

## 20. Ringkasan Commit

- Commit utama: `feat(tahap-10): add workspace board member and invite UI`.
- File baru:
  - API client: `apps/web/src/lib/api/board-api.ts` (lengkap), `workspace-api.ts` (lengkap), `client.ts` tambah `apiPut`.
  - Stores: `workspace-store.ts` (tambah mutation), `board-store.ts` (baru), `permission-store.ts` (baru), `toast-store.ts` (baru).
  - Permission labels: `apps/web/src/lib/permissions/permission-labels.ts`.
  - Komponen umum: `Modal`, `ConfirmDialog`, `TextInput`, `TextArea`, `Select`, `Toggle`, `Checkbox`, `Tabs`, `DropdownMenu`, `Table`, `FormField`, `ToastHost`, `PermissionHint`.
  - Komponen workspace: `CreateWorkspaceModal`, `EditWorkspaceModal`, `WorkspaceSettingsPanel`, `WorkspaceMembersPanel`, `WorkspaceInvitationsPanel`, `InviteWorkspaceMemberModal`, `WorkspaceMemberRoleSelect`, `WorkspaceAccessScopeSelect`, `WorkspaceDangerZone`.
  - Komponen board: `CreateBoardModal`, `EditBoardModal`, `BoardSettingsPanel`, `BoardMembersPanel`, `BoardInvitationsPanel`, `InviteBoardMemberModal`, `BoardMemberRoleSelect`, `BoardPermissionEditor`, `BoardPermissionGrid`, `BoardDangerZone`, `BoardVisibilityBadge`, `BoardVisibilitySelect`.
  - Docs: `docs/tahap-10-workspace-board-member-invite-ui.md`.
- File yang diubah: `README.md`, `.kiro/steering/tahap-tahap.md`, `apps/web/src/routes/app/+layout.svelte`, `apps/web/src/routes/app/+page.svelte`, `apps/web/src/routes/app/workspaces/[workspaceId]/+page.svelte`, `apps/web/src/routes/app/workspaces/[workspaceId]/boards/[boardId]/+page.svelte`, `apps/web/src/routes/accept-invitation/+page.svelte`, `apps/web/src/lib/stores/session-store.ts` (tambah `refresh`), `apps/web/src/lib/stores/index.ts`, `apps/web/src/lib/api/index.ts`.
