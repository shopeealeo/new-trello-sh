---
inclusion: always
---

# Steering: Sistem Permission New Trello

## Prinsip Kunci

1. **Deny by default.** Jika tidak ada permission yang explicit allow, aksi ditolak.
2. **Server-side only.** Frontend boleh menyembunyikan tombol sebagai UX, tapi tidak boleh jadi satu-satunya gerbang.
3. **Most specific permission wins.** Board override > Workspace role > Default.
4. **Setiap perubahan permission wajib masuk activity_logs.**
5. **Setiap endpoint protected wajib lewat permission check.**

## Master Account Rule

**Definisi:** Master account adalah daftar email yang diizinkan **membuat workspace baru**. Itu saja. Master account **bukan** super admin, **bukan** platform admin, **bukan** user dengan akses global.

- Daftar email master ada di tabel `master_accounts`.
- **Hanya** email master yang boleh:
  - Memanggil `POST /workspaces` (membuat workspace).
  - Mengelola tabel `master_accounts` itu sendiri (menambah / menghapus email master lain).
- Saat master membuat workspace, master otomatis terdaftar di `workspace_members` dengan role `owner` untuk workspace **itu saja**.
- Master account **tidak** otomatis menjadi anggota workspace yang dibuat master lain. Untuk masuk ke workspace master lain, dia harus diundang seperti user biasa.
- User biasa (bukan master) **tidak boleh** membuat workspace. Frontend menyembunyikan tombol; Worker menolak dengan 403.

### Master Account vs Platform Admin

Ini dua konsep **berbeda**, jangan digabung.

| Konsep | Makna | Cakupan akses |
| --- | --- | --- |
| `master_account` | Email yang boleh **membuat workspace**. | Hanya workspace yang **dia sendiri buat** (sebagai `owner`). |
| `platform_admin` | (Masih konsep, **belum diimplementasikan**.) Role operasional global untuk maintenance/observasi platform. | Akses global lintas workspace (misal untuk monitoring backup, memelihara `master_accounts`, audit system-level). |

Aturan:
- Sampai Tahap 16, **platform_admin belum ada** di codebase. Semua operasi global dilakukan via skrip CLI oleh orang yang punya akses Wrangler + Worker secret.
- Jika di masa depan dibutuhkan, `platform_admin` akan jadi role terpisah di tabel sendiri (misal `platform_admins`), bukan memperluas arti `master_account`.
- **Jangan** implementasikan "master bisa lihat semua workspace" sebagai shortcut untuk operasional. Itu akan menciptakan super user permanen yang tidak pernah audited, dan bertentangan dengan prinsip akses terkontrol.

## Login Google Rule

Flow akses:

```
1. User login Google → Firebase Auth → ID token.
2. Frontend POST /auth/session dengan Bearer token.
3. Worker verify token via JWKS.
4. Worker cek email user:
   a. Apakah ada di master_accounts?
      → Yes: user granted, flag is_master = true.
   b. Apakah ada invitation aktif (status='pending', tidak expired)?
      → Yes: buat entry workspace_members/board_members, update invitation.
   c. Apakah sudah ada entry workspace_members atau board_members?
      → Yes: user granted.
5. Jika semua tidak terpenuhi → 403:
   "Akun Anda belum diundang ke aplikasi ini."
6. Invitation token (jika ada) wajib cocok dengan email login.
   Token dengan email A tidak boleh di-accept oleh login email B.
```

## Workspace Invite Rule

- Hanya user dengan role `owner` atau `admin` di workspace yang bisa mengundang.
- Invite wajib menentukan:
  - `email` (Gmail target)
  - `role` workspace (lihat hierarki di bawah)
  - `access_scope`: `'full_workspace'` atau `'assigned_boards_only'`
  - `expires_at` (default 7 hari)

  Keterangan:
  - `full_workspace` — user bisa melihat semua board di workspace (kecuali override deny).
  - `assigned_boards_only` — user hanya bisa melihat board yang dia punya entry `board_members`. Role `limited_guest` **selalu** dianggap `assigned_boards_only`.
- Invitation token adalah random yang disimpan di tabel `invitations`.
- Invitation hanya bisa di-accept oleh user yang login Google dengan email yang sama.
- Invitation bisa di-revoke oleh owner/admin sebelum accepted.
- Semua aksi (invite sent, accepted, revoked, expired) masuk `activity_logs`.

## Board Invite Rule

- Hanya user dengan permission `board.invite_member` yang bisa mengundang ke board.
- Board invite berbeda dari workspace invite:
  - `scope = 'board'`
  - `board_id` wajib di-set
  - Workspace membership user akan diset sebagai `limited_guest` (bukan member penuh).
- User board-invite **hanya** boleh melihat board yang di-grant.
- User board-invite **tidak** boleh:
  - Melihat board lain di workspace (list board disaring di Worker).
  - Melihat member list workspace.
  - Melihat workspace settings.
- Internal representation: user tetap jadi `workspace_members` dengan role `limited_guest`, tapi API/UI memblokir akses di luar board yang di-grant.

## Role Hierarchy Workspace

```
owner > admin > manager > member > viewer > limited_guest
```

| Role | Deskripsi | Permission default |
| --- | --- | --- |
| `owner` | Pembuat workspace, akses penuh | Semua di workspace, tidak bisa dihapus kecuali oleh master |
| `admin` | Kelola workspace, board, member | Semua kecuali delete workspace |
| `manager` | Kelola board yang ditugaskan | Manage board assigned, tidak kelola member workspace |
| `member` | Kontribusi aktif | CRUD card di board yang dia punya akses |
| `viewer` | Pembaca | Read-only di semua resource yang dia punya akses |
| `limited_guest` | User board-invite | Akses hanya board tertentu (via board_members) |

## Permission Keys (Board-Level)

Daftar lengkap permission di dalam board:

### Board
- `board.view` — Melihat papan
- `board.update` — Mengubah nama/deskripsi papan
- `board.archive` — Mengarsipkan papan
- `board.restore` — Memulihkan papan dari arsip
- `board.delete` — Menghapus papan
- `board.invite_member` — Mengundang anggota ke papan
- `board.manage_roles` — Mengatur peran anggota papan
- `board.view_activity` — Melihat riwayat aktivitas papan
- `board.export` — Mengekspor papan

### List (Daftar)
- `list.create` — Membuat daftar
- `list.update` — Mengganti nama / properti daftar
- `list.move` — Memindahkan urutan daftar
- `list.archive` — Mengarsipkan daftar
- `list.restore` — Memulihkan daftar
- `list.delete` — Menghapus daftar

### Card (Kartu)
- `card.view` — Melihat kartu
- `card.create` — Membuat kartu
- `card.update` — Mengubah kartu
- `card.move` — Memindahkan kartu
- `card.archive` — Mengarsipkan kartu
- `card.restore` — Memulihkan kartu
- `card.delete` — Menghapus kartu
- `card.assign_member` — Menugaskan anggota ke kartu
- `card.manage_labels` — Mengatur label
- `card.set_due_date` — Mengatur tenggat
- `card.comment` — Mengomentari kartu
- `card.upload_attachment` — Mengunggah lampiran
- `card.view_activity` — Melihat aktivitas kartu

## Permission Matrix Default (per Role)

Tanda: `✓` = allow, `-` = deny, `R` = read-only.

| Permission | owner | admin | manager | member | viewer | limited_guest* |
| --- | --- | --- | --- | --- | --- | --- |
| board.view | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (hanya board yg di-grant) |
| board.update | ✓ | ✓ | ✓ | - | - | - |
| board.archive | ✓ | ✓ | ✓ | - | - | - |
| board.restore | ✓ | ✓ | ✓ | - | - | - |
| board.delete | ✓ | ✓ | - | - | - | - |
| board.invite_member | ✓ | ✓ | ✓ | - | - | - |
| board.manage_roles | ✓ | ✓ | - | - | - | - |
| board.view_activity | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| board.export | ✓ | ✓ | ✓ | - | - | - |
| list.create | ✓ | ✓ | ✓ | ✓ | - | - |
| list.update | ✓ | ✓ | ✓ | ✓ | - | - |
| list.move | ✓ | ✓ | ✓ | ✓ | - | - |
| list.archive | ✓ | ✓ | ✓ | - | - | - |
| list.restore | ✓ | ✓ | ✓ | - | - | - |
| list.delete | ✓ | ✓ | ✓ | - | - | - |
| card.view | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| card.create | ✓ | ✓ | ✓ | ✓ | - | - |
| card.update | ✓ | ✓ | ✓ | ✓ | - | - |
| card.move | ✓ | ✓ | ✓ | ✓ | - | - |
| card.archive | ✓ | ✓ | ✓ | ✓ | - | - |
| card.restore | ✓ | ✓ | ✓ | ✓ | - | - |
| card.delete | ✓ | ✓ | ✓ | - | - | - |
| card.assign_member | ✓ | ✓ | ✓ | ✓ | - | - |
| card.manage_labels | ✓ | ✓ | ✓ | ✓ | - | - |
| card.set_due_date | ✓ | ✓ | ✓ | ✓ | - | - |
| card.comment | ✓ | ✓ | ✓ | ✓ | - | - |
| card.upload_attachment | ✓ | ✓ | ✓ | ✓ | - | - |
| card.view_activity | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

\* `limited_guest` hanya efektif bila ada entry di `board_members` untuk board tertentu. Tanpa itu, user ditolak.

## Board Permission Override

Tabel `board_permission_overrides` dapat:

- **Grant explicit**: memberi permission yang default role tidak punya.
- **Deny explicit**: menolak permission yang default role punya.

Resolusi permission untuk aksi X oleh user U pada board B:

```
1. Cek board_members(U, B): jika tidak ada, cek workspace_members(U, workspace_of(B)).
   - Jika U = limited_guest di workspace dan tidak ada board_members entry → DENY.
   - Jika keduanya tidak ada → DENY.
2. Dapatkan effective_role:
   - Ada board_members → role dari board_members.
   - Tidak ada → role dari workspace_members.
3. Dapatkan default_permission = permission_matrix[effective_role][X].
4. Cek board_permission_overrides(U, B, X):
   - action='deny' → DENY (paling menang).
   - action='allow' → ALLOW.
   - tidak ada → fallback ke default_permission.
5. Hasil final: ALLOW atau DENY.
```

## Server-Side Permission Rule

Setiap endpoint mutation Worker **wajib**:

```
// pseudocode
async function handler(req) {
  const user = await verifyAndLoadUser(req);
  const resource = await loadResource(req.params);
  const allowed = await permissionService.check({
    user,
    action: 'card.move',
    context: { boardId: resource.board_id, resource },
  });
  if (!allowed) return respond403('Anda tidak memiliki izin untuk memindahkan kartu ini.');
  // lanjut transaksi mutation + activity_logs + outbox
}
```

Tidak ada endpoint mutation yang boleh skip permission check, kecuali endpoint publik seperti `/auth/session` (yang punya logic auth sendiri) atau endpoint health.

## Contoh Skenario Akses

### Skenario 1: User eksternal diundang hanya ke satu board
- Andi di-invite ke Board "Klien X" oleh admin workspace "Studio".
- Andi bukan master, belum ada di workspace Studio.
- Worker saat accept invitation:
  - Insert `users` (jika belum ada).
  - Insert `workspace_members` (role='limited_guest').
  - Insert `board_members` untuk Board "Klien X".
- Andi login:
  - `GET /workspaces/:id/boards` → Worker memfilter hanya board yang `board_members` punya entry untuk Andi. Andi hanya lihat Board "Klien X".
  - `GET /workspaces/:id/members` → 403, Andi tidak lihat member list workspace.
  - `GET /boards/{board_lain_id}` → 403, Andi tidak di `board_members` untuk board lain.

### Skenario 2: Member workspace dengan access_scope=full_workspace
- Budi di-invite dengan role `member` dan `access_scope='full_workspace'`.
- Budi otomatis bisa lihat semua board di workspace (tanpa perlu entry board_members per board).
- Permission card CRUD mengikuti matrix role `member`.

### Skenario 3: Member workspace dengan access_scope=assigned_boards_only
- Citra di-invite sebagai `member` dengan `access_scope='assigned_boards_only'`.
- Citra hanya melihat board yang dia punya entry `board_members`.
- Ketika admin add Citra ke board baru, Worker insert `board_members`.

### Skenario 4: Override deny
- Dedi adalah `admin` workspace.
- Board "Rahasia Direksi" punya `board_permission_overrides(Dedi, board.view, deny)`.
- Dedi tidak bisa melihat board tersebut meski role admin biasanya allow.

### Skenario 5: User tidak diundang mencoba login
- Eka login Google.
- Worker cek: bukan master, tidak ada `workspace_members`, tidak ada `board_members`, tidak ada invitation pending untuk email Eka.
- Return 403: "Akun Anda belum diundang ke aplikasi ini."

### Skenario 6: Invitation email mismatch
- Fani diundang dengan email `fani@example.com`.
- Fani klik link, tapi login dengan Google account `fani2@gmail.com`.
- Worker tolak: email login tidak cocok dengan invitation. Pesan:
  - "Undangan ini ditujukan untuk email lain. Silakan login dengan email yang sesuai."

## Aturan untuk Kode Worker

1. **Jangan hardcode role check** di handler (misal `if user.role === 'admin'`). Selalu via permission service.
2. **Jangan cek permission di frontend saja.** Frontend boleh hide tombol, tapi Worker tetap validasi.
3. **Jangan trust `user.role`** dari token. Ambil dari DB per request (bisa cached singkat).
4. **Semua permission check** punya test unit (Tahap 16).
5. **Setiap perubahan permission** (role change, override insert/delete) masuk `activity_logs` dengan `action='permission.changed'`.
