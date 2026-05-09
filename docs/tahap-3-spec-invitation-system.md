# Spec Tahap 3 — Invitation System

> Dokumen ini adalah spesifikasi produk dan teknis untuk **sistem undangan** New Trello (workspace-level dan board-level).
> Tidak ada migration SQL final, API, atau UI yang dibangun di Tahap 3. Seluruh isi bersifat konseptual sebagai dasar Tahap 4+.

---

## 1. Ringkasan

New Trello adalah aplikasi **invite-only**.

User hanya bisa masuk aplikasi jika:

1. dia adalah **master account aktif**, **atau**
2. dia memiliki **invitation aktif** (workspace-level atau board-level) yang belum kedaluwarsa dan belum dicabut.

Seluruh invitation berbasis **email Google/Gmail**. Email login user via Firebase Auth Google harus cocok persis dengan email yang diundang (case-insensitive, lowercased).

Ada dua jenis invitation:

- **Workspace Invitation** — user diundang ke seluruh ruang kerja, dengan role dan `access_scope` tertentu.
- **Board Invitation** — user diundang hanya ke satu papan; user otomatis menjadi `limited_guest` di workspace dan hanya bisa melihat papan tersebut.

---

## 2. Tujuan Sistem Undangan

1. **Mencegah akses terbuka.** Aplikasi tidak ada alur self-register; satu-satunya jalan masuk adalah undangan.
2. **Membatasi user hanya ke workspace atau papan tertentu.** Owner/admin bisa sempit atau luas dalam memberi akses.
3. **Mendukung kolaborator eksternal (klien, kontraktor, reviewer).** Mereka diundang ke papan tertentu tanpa melihat isi workspace lain.
4. **Mendukung klien yang hanya boleh lihat satu papan.** Mereka login sebagai `limited_guest` dengan `assigned_boards_only`.
5. **Memberi kontrol penuh pada owner/admin.** Siapa di-invite, kapan, dengan role apa, kapan dicabut, semua dicatat di `activity_logs`.

---

## 3. Jenis Undangan

### 3.1 Workspace Invitation

- User diundang ke **ruang kerja**.
- User mendapat **role workspace**: `admin`, `manager`, `member`, `viewer` (biasanya bukan `owner`, karena owner ditunjuk lewat transfer kepemilikan, bukan invite).
- `access_scope` menentukan cakupan akses:
  - **`full_workspace`** — user bisa melihat semua papan di workspace sesuai role. Tidak berarti bisa melakukan semua aksi; aksi tetap dibatasi permission matrix.
  - **`assigned_boards_only`** — user hanya bisa melihat papan yang eksplisit diberikan (via `board_members` terpisah, atau auto-assign saat accept).
- `full_workspace` tidak membuka "Semua Papan" secara otomatis — tetap tergantung visibility per board.
- `limited_guest` selalu terikat `assigned_boards_only`; tidak bisa `full_workspace`.

### 3.2 Board Invitation

- User diundang hanya ke **papan tertentu**.
- User **tidak boleh** melihat papan lain di workspace.
- User secara internal dibuat sebagai `limited_guest` di workspace (role `limited_guest`, `access_scope='assigned_boards_only'`) supaya punya konteks workspace minimal.
- Akses sebenarnya dikontrol oleh:
  - `board_members` — row per user per board yang di-grant.
  - `board_permission_overrides` — override permission spesifik (allow/deny explicit).
- Saat accept board invitation:
  - Jika user sudah jadi member workspace (role lebih tinggi), **tidak** diturunkan. Dia tetap dengan role workspace-nya, hanya ditambah entry di `board_members`.
  - Jika user belum pernah jadi member workspace, row `workspace_members` baru dibuat dengan `role='limited_guest'` + `access_scope='assigned_boards_only'`.

---

## 4. State Machine Undangan

Setiap invitation punya status: `pending`, `accepted`, `revoked`, `expired`.

### Aturan transisi:

- `pending` → `accepted`: user login dengan email yang cocok, workspace/board masih aktif, invitation belum expired/revoked.
- `pending` → `revoked`: owner/admin (yang punya permission) mencabut.
- `pending` → `expired`: saat `expires_at <= now()` dicek saat read atau saat cron purge menandai.
- `accepted` → (final, tidak bisa berubah kecuali user di-remove dan diundang ulang, yang merupakan invitation baru).
- `revoked` → (final).
- `expired` → (final).

### Syarat tambahan untuk accept:

- Token invitation saja **tidak cukup**.
- Email Firebase Auth **harus sama** dengan `invitations.email` (case-insensitive).
- Workspace (dan jika board invitation, board juga) harus aktif (`deleted_at IS NULL`, `archived_at IS NULL`).
- User harus `email_verified=true` di Firebase.

### Tabel Transisi

| Status Saat Ini | Aksi | Status Baru | Syarat |
| --- | --- | --- | --- |
| `pending` | Accept | `accepted` | Email login cocok; workspace/board aktif; invitation belum expired; token valid |
| `pending` | Revoke | `revoked` | Actor punya permission `workspace.invite_member` atau `board.invite_member` sesuai scope |
| `pending` | Expire (otomatis) | `expired` | `now() >= expires_at` |
| `pending` | Resend | `pending` (tetap) | Actor punya permission; sistem hanya update `expires_at`, `updated_at`, kirim ulang token baru |
| `accepted` | Any | (tidak bisa) | Invitation sudah final |
| `revoked` | Accept | (ditolak) | Pesan: *"Undangan sudah dicabut."* |
| `revoked` | Resend | (ditolak) | Buat invitation baru, bukan resend |
| `expired` | Accept | (ditolak) | Pesan: *"Undangan sudah kedaluwarsa."* |
| `expired` | Resend | (ditolak, buat baru) | Owner buat invitation baru dengan expires_at segar |

---

## 5. Alur Invite Workspace

Flow detail:

```
--- Sisi pengundang ---
1. Owner/Admin membuka halaman "Anggota Ruang Kerja"
   (/w/[workspace_id]/members atau /w/[workspace_id]/invitations).
2. Klik tombol "Undang Anggota".
3. Modal muncul. Isi:
   - Email Gmail target (wajib, format email valid).
   - Peran: Admin / Manajer / Anggota / Pembaca.
   - Cakupan akses:
     * Seluruh Ruang Kerja (full_workspace)
     * Hanya Papan yang Diberikan (assigned_boards_only)
   - Pesan opsional untuk penerima.
4. Frontend generate:
   - invitation_id = crypto.randomUUID()
   - mutation_id = crypto.randomUUID()
   - raw_token = crypto.randomUUID() + random bytes (URL-safe)
   - raw_token disimpan sementara di memori frontend untuk dikirim via tautan/email.
5. Frontend POST ke Worker /workspaces/:id/invitations:
   body: {
     mutation_id,
     id: invitation_id,
     email,
     role,
     access_scope,
     message,
     raw_token  // dikirim sekali, disimpan hash di server
   }

--- Sisi Worker ---
6. Middleware: CORS + rate limit + verify ID token + load user context.
7. Idempotency check via mutation_id.
8. Permission check: workspace.invite_member di workspace_id.
9. Validasi payload (zod):
   - email valid, lowercase normalized.
   - role ∈ {admin, manager, member, viewer}.
   - access_scope ∈ {full_workspace, assigned_boards_only}.
10. Duplicate guard:
    SELECT * FROM workspace_invitations
    WHERE workspace_id=? AND lower(email)=? AND status='pending'
    Jika ada → tolak 409 atau auto-resend (kebijakan default: tolak dengan pesan
    "Undangan pending untuk email ini sudah ada.").
11. Member check:
    SELECT * FROM workspace_members
    WHERE workspace_id=? AND user_id IN (SELECT id FROM users WHERE lower(email)=?)
      AND status='active'
    Jika sudah member aktif → tolak: "Pengguna ini sudah menjadi anggota."
12. Hitung expires_at = now() + 7 hari (default, bisa diatur di env).
13. Hash token: token_hash = SHA-256(raw_token).
14. db.batch([
      INSERT INTO workspace_invitations (
        id, workspace_id, email, role, access_scope, token_hash,
        status='pending', invited_by, expires_at, created_at, updated_at
      ),
      INSERT INTO activity_logs (..., action='invitation.sent', entity_type='invitation', entity_id=invitation_id, payload_json={scope:'workspace', email:masked, role, access_scope}),
      INSERT INTO realtime_outbox (..., entity_type='invitation', action='created')
    ])
15. Worker respond { ok: true, data: { invitation: {..., accept_link: "/undangan/terima?token=RAW"} } }.
    Catatan: accept_link disusun oleh Worker dengan raw_token supaya frontend bisa render atau kirim via channel lain. Setelah response terkirim, raw_token TIDAK disimpan di Worker.

--- Sisi penerima ---
16. Penerima menerima tautan accept (via share manual, email Tahap 15+, atau salin tempel).
17. Penerima membuka /undangan/terima?token=RAW.
18. Frontend menampilkan halaman "Terima Undangan" (belum login).
19. Frontend minta login via Firebase Auth Google.
20. Setelah login, frontend POST /invitations/accept dengan body { token: RAW }.
21. Worker:
    a. Verify ID token + load user.
    b. Hash raw_token → lookup di workspace_invitations by token_hash.
    c. Cek status='pending', expires_at > now(), workspace aktif.
    d. Cek email invitation == email Firebase (lowercased). Kalau mismatch → 403:
       "Undangan ini ditujukan untuk email lain. Silakan masuk dengan email yang sesuai."
    e. Dalam batch:
       - UPDATE workspace_invitations SET status='accepted', accepted_by=user.id, accepted_at=now(), updated_at=now()
       - INSERT INTO workspace_members (...) dengan role + access_scope dari invitation.
       - INSERT activity_logs (invitation.accepted, workspace.member.added)
       - INSERT realtime_outbox
    f. Respond workspace info.
22. Frontend redirect ke /w/{workspace_id}.
```

**Catatan keamanan:**
- `raw_token` hanya dikirim dari Worker ke frontend pengundang **sekali**, saat invitation dibuat. Setelah itu hanya `token_hash` yang disimpan di DB.
- Frontend yang mengirim token ke penerima (salin tempel, atau via email Tahap 15+).
- Endpoint accept tidak pernah log raw_token; hanya log `invitation_id` di activity log.

---

## 6. Alur Invite Board

Flow detail:

```
--- Sisi pengundang ---
1. Owner / Admin / Board Admin membuka "Pengaturan Akses Papan" di /w/:ws/b/:board/settings/access.
2. Klik "Undang ke Papan".
3. Modal:
   - Email Gmail target.
   - Peran papan: board_admin / manager / editor / commenter / viewer / external_client.
   - Custom permission override (opsional, advanced).
4. Frontend generate invitation_id, mutation_id, raw_token.
5. Frontend POST /boards/:id/invitations.

--- Sisi Worker ---
6. Verify + permission check: board.invite_member di board_id.
7. Validasi payload.
8. Duplicate guard:
   SELECT * FROM board_invitations
   WHERE board_id=? AND lower(email)=? AND status='pending'
9. Member check:
   SELECT * FROM board_members
   WHERE board_id=? AND user_id IN (SELECT id FROM users WHERE lower(email)=?)
   Jika sudah → tolak: "Pengguna ini sudah menjadi anggota papan."
10. Hash token.
11. db.batch([
      INSERT INTO board_invitations (
        id, workspace_id, board_id, email, role, permissions_json,
        token_hash, status='pending', invited_by, expires_at, created_at, updated_at
      ),
      INSERT INTO activity_logs (action='invitation.sent', payload_json={scope:'board', board_id, email, role}),
      INSERT INTO realtime_outbox (...)
    ])
12. Respond invitation metadata + accept_link.

--- Sisi penerima ---
13. Penerima login Google dengan email target.
14. POST /invitations/accept dengan token.
15. Worker:
    a. Hash → lookup board_invitations.
    b. Cek pending, expires_at, board aktif, workspace aktif.
    c. Cek email match.
    d. Tentukan workspace membership:
       i. Jika sudah ada row workspace_members aktif untuk user: JANGAN ubah role-nya.
       ii. Jika belum: INSERT workspace_members dengan role='limited_guest',
           access_scope='assigned_boards_only', status='active', joined_at=now().
    e. INSERT board_members (id, board_id, user_id, role, permissions_json, status='active').
    f. Jika permissions_json ada di invitation, copy ke board_members atau ke
       board_permission_overrides (keputusan: copy ke board_members.permissions_json
       untuk kemudahan; tabel overrides dipakai saat admin nanti ubah per-user).
    g. UPDATE board_invitations → status='accepted', accepted_by, accepted_at.
    h. Insert activity_logs:
       - invitation.accepted
       - board.member.added
       - (optional) workspace.member.added jika baru dibuat sebagai limited_guest.
    i. Insert realtime_outbox untuk masing-masing.
16. Respond board info + redirect URI.
17. Frontend navigate ke /w/{workspace_id}/b/{board_id}.
18. UI workspace dashboard memfilter daftar board: hanya board yang ada di board_members
    untuk user ini (limited_guest tidak pernah melihat daftar workspace-wide boards).
```

---

## 7. Aturan Keamanan Invitation

1. **Token di-hash.** Kolom `token_hash` berisi SHA-256 dari raw token. Raw token tidak pernah disimpan.
2. **Token harus punya expiry.** Default 7 hari. Bisa diatur lebih pendek untuk board-invite sensitif (misal 24 jam).
3. **Accept harus via Google Sign-In.** Tidak ada link-only accept tanpa login.
4. **Email login harus cocok** dengan `invitations.email` (lowercased comparison).
5. **Revoked/expired invitation tidak bisa dipakai.** Worker cek status sebelum apply mutation.
6. **API revoke wajib cek permission.** Permission: `workspace.invite_member` (untuk workspace-invite) atau `board.invite_member` (untuk board-invite) + ownership workspace/board.
7. **Activity log wajib** untuk setiap event (sent, accepted, revoked, expired — expired otomatis oleh cron).
8. **Board-level invitation tidak boleh membuka akses ke board lain.** Worker saat insert `board_members` hanya insert untuk `board_id` yang spesifik.
9. **Token tidak boleh di-log** di console, metrics, atau activity log. `activity_logs` hanya menyimpan `invitation_id` + email (boleh masked).
10. **Rate limit** invitation: max 20 invitation / menit / user (lihat `security.md`).
11. **One-time token** — setelah accept sukses, token_hash tidak bisa dipakai lagi (status sudah `accepted`).
12. **Brute-force protection.** Endpoint accept diratelimit per IP (misal 10 upaya/menit); lookup invalid token tidak membocorkan info (timing attack).

---

## 8. Duplicate Invitation Rules

### 8.1 Workspace-level

- Jika ada invitation `status='pending'` untuk `(workspace_id, email lowercased)` yang sama, **jangan** buat duplikat.
- Worker return **409 Conflict** dengan pesan: *"Undangan pending untuk email ini sudah ada. Silakan kirim ulang atau cabut terlebih dahulu."*
- Tombol "Kirim Ulang": update `expires_at` ke `now()+7d`, regenerate raw_token, update `token_hash`, `updated_at`. Status tetap `pending`. Insert activity log `invitation.resent` (opsional action; default bisa pakai `invitation.sent` dengan payload `{resend: true}`).
- Jika user yang diundang sudah jadi member aktif (`workspace_members.status='active'`), tolak: *"Pengguna ini sudah menjadi anggota."*.

### 8.2 Board-level

- Jika ada invitation `status='pending'` untuk `(board_id, email lowercased)` yang sama, **jangan** buat duplikat.
- Pesan dan behavior sama seperti workspace-level.
- Jika user sudah jadi `board_members` aktif, tolak: *"Pengguna ini sudah menjadi anggota papan."*.

### 8.3 Campuran

- User boleh punya **workspace-invite pending** dan **board-invite pending** secara bersamaan (workspace scope dan board scope terpisah). Saat accept workspace-invite dulu, role workspace user naik; accept board-invite kemudian menambah row di `board_members`. Tidak saling konflik.
- Jika user menerima workspace-invite lebih dulu (role `member` + `full_workspace`), dan kemudian mencoba accept board-invite untuk workspace yang sama, Worker memperlakukan board-invite sebagai tambahan `board_members` + permissions override; role workspace tidak diturunkan menjadi `limited_guest`.

---

## 9. Edge Cases

1. **Email invitation tidak sama dengan email Google login** → tolak dengan pesan: *"Email login tidak cocok dengan email undangan."*.
2. **Invitation expired** → tolak: *"Undangan sudah kedaluwarsa."*.
3. **Invitation revoked** → tolak: *"Undangan sudah dicabut."*.
4. **User sudah menjadi workspace member aktif** → saat klik accept link baru, Worker return 409: *"Anda sudah menjadi anggota ruang kerja ini."* + redirect ke workspace.
5. **User sudah menjadi board member aktif** → 409: *"Anda sudah menjadi anggota papan ini."*.
6. **User punya workspace invite dan board invite bersamaan** → keduanya independen. Accept salah satu tidak otomatis accept yang lain. UI menampilkan keduanya sebagai "Undangan tertunda".
7. **Invite dikirim ulang ke email yang sama** → blok duplicate pending; tombol "Kirim Ulang" me-reset `expires_at` dan `token_hash`.
8. **Board diarsipkan sebelum invitation diterima** → saat accept, Worker tolak: *"Papan ini telah diarsipkan. Hubungi admin."*. Invitation tetap `pending` (bisa dicabut manual).
9. **Workspace diarsipkan sebelum invitation diterima** → saat accept, Worker tolak: *"Ruang kerja ini telah diarsipkan."*. Invitation tetap `pending`.
10. **User login sebelum admin mengirim undangan** → user masuk, tidak punya invitation, Worker tolak: *"Akun Anda belum diundang ke aplikasi ini."*. User keluar, admin kirim invite, user masuk ulang — sukses.
11. **User menerima board invite tetapi workspace sudah dihapus** → saat accept, Worker tolak karena `workspace.deleted_at IS NOT NULL`. Invitation tetap `pending`, tapi praktis tidak bisa diterima (cron akan mark `expired` setelah deadline).
12. **Owner mengubah role sebelum undangan diterima** → UI revoke invitation lama, buat invitation baru dengan role baru. Jika tidak revoke, invitation lama tetap berlaku dengan role lama saat accept.
13. **User menerima undangan dari perangkat berbeda** → token di URL portable antar perangkat; yang penting saat klik accept, user login Google dengan email yang cocok.
14. **Invitation token bocor** (misal dikirim ke grup chat):
    - Risiko: siapa pun yang tahu token + bisa login dengan email yang cocok.
    - Mitigasi: token+email cocok wajib keduanya; kalau hanya token bocor tanpa email target, tidak bisa dipakai.
    - Revoke segera jika suspect bocor: owner cabut invitation, buat yang baru.
15. **Email menggunakan huruf besar/kecil berbeda** → sistem **selalu** lowercase email saat simpan dan saat compare. `Alice@gmail.com` dan `alice@gmail.com` diperlakukan sebagai email yang sama.

---

## 10. Data Model Konseptual

> **Tidak ada SQL final di sini.** Struktur ini acuan untuk Tahap 4.

### 10.1 `workspace_invitations`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK (dari frontend). |
| `workspace_id` | FK `workspaces.id`. |
| `email` | Email target, lowercased. |
| `role` | Enum: `admin`, `manager`, `member`, `viewer`. |
| `access_scope` | Enum: `full_workspace`, `assigned_boards_only`. |
| `token_hash` | SHA-256 dari raw token. |
| `status` | Enum: `pending`, `accepted`, `revoked`, `expired`. |
| `invited_by` | FK `users.id`. |
| `accepted_by` | FK `users.id`, nullable. |
| `expires_at` | Unix millis. |
| `created_at` | Unix millis. |
| `updated_at` | Unix millis. |
| `accepted_at` | Unix millis, nullable. |
| `revoked_at` | Unix millis, nullable. |
| `revoked_by` | FK `users.id`, nullable. |

**Constraint:**
- Unique index pada `(workspace_id, email, status)` filter `status='pending'` untuk cegah duplicate pending.

### 10.2 `board_invitations`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `workspace_id` | FK `workspaces.id`. |
| `board_id` | FK `boards.id`. |
| `email` | Lowercased. |
| `role` | Enum: `board_admin`, `manager`, `editor`, `commenter`, `viewer`, `external_client`. |
| `permissions_json` | JSON override allow/deny opsional saat accept. |
| `token_hash` | SHA-256. |
| `status` | Enum: `pending`, `accepted`, `revoked`, `expired`. |
| `invited_by` | FK `users.id`. |
| `accepted_by` | FK `users.id`, nullable. |
| `expires_at` | Unix millis. |
| `created_at` | Unix millis. |
| `updated_at` | Unix millis. |
| `accepted_at` | Unix millis, nullable. |
| `revoked_at` | Unix millis, nullable. |
| `revoked_by` | FK `users.id`, nullable. |

**Constraint:**
- Unique index pada `(board_id, email, status)` filter `status='pending'`.

### 10.3 `workspace_members`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `workspace_id` | FK. |
| `user_id` | FK. |
| `role` | Enum `owner/admin/manager/member/viewer/limited_guest`. |
| `access_scope` | Enum `full_workspace/assigned_boards_only`. |
| `status` | Enum `active/suspended/removed`. |

### 10.4 `board_members`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `board_id` | FK. |
| `user_id` | FK. |
| `role` | Enum `board_admin/manager/editor/commenter/viewer/external_client`. |
| `permissions_json` | JSON override opsional (dibahas lebih lanjut di permission-model spec). |
| `status` | Enum `active/suspended/removed`. |

---

## 11. Activity Log Invitation

Action yang wajib dicatat:

| Action | Ketika |
| --- | --- |
| `invitation.sent` | Workspace/board invitation dibuat |
| `invitation.resent` | Tombol "Kirim Ulang" di-klik (opsional; boleh merge ke `invitation.sent` dengan payload `{resend:true}`) |
| `invitation.accepted` | User accept sukses |
| `invitation.revoked` | Owner/admin mencabut |
| `invitation.expired` | Cron mark expired |
| `workspace.member.added` | Side-effect accept (workspace invite atau board invite ketika user baru) |
| `workspace.member.role_changed` | Role member diubah (efek samping: sedikit konteks tentang invitation history) |
| `board.member.added` | Side-effect accept board invite |
| `board.permission.overridden` | Jika invitation bawa `permissions_json` yang di-apply sebagai override |

### Contoh summary Bahasa Indonesia

- *"{actor_name} mengundang {target_email} ke ruang kerja."*
- *"{actor_name} mengundang {target_email} ke papan {board_name}."*
- *"{target_email} menerima undangan."*
- *"{actor_name} mencabut undangan untuk {target_email}."*
- *"Undangan untuk {target_email} kedaluwarsa."* (actor_name = 'Sistem')

---

## 12. Pesan UI Bahasa Indonesia

### Modal Undangan
- Tombol: **Undang Anggota** / **Undang ke Papan**
- Label: **Email undangan**
- Placeholder: *"nama@gmail.com"*
- Label: **Pilih peran**
- Label: **Pilih cakupan akses**
- Opsi: **Seluruh Ruang Kerja** / **Hanya Papan yang Diberikan**
- Label: **Pesan untuk penerima (opsional)**
- Tombol kirim: **Kirim Undangan**
- Tombol batal: **Batalkan**

### Sukses / Error
- Sukses: *"Undangan berhasil dibuat."*
- Sukses (sudah ada pending, resend): *"Undangan dikirim ulang dengan masa berlaku baru."*
- Duplicate pending: *"Undangan pending untuk email ini sudah ada."*
- Sudah member: *"Pengguna ini sudah menjadi anggota."*
- Email tidak valid: *"Format email tidak valid."*
- Permission denied: *"Anda tidak memiliki izin untuk mengundang anggota."*

### Accept Page
- Judul: *"Terima Undangan"*
- Isi workspace-level: *"Anda diundang oleh {inviter_name} untuk bergabung ke ruang kerja **{workspace_name}** sebagai **{role}**."*
- Isi board-level: *"Anda diundang oleh {inviter_name} untuk mengakses papan **{board_name}** sebagai **{role}**."*
- Tombol: **Terima Undangan** / **Tolak**
- Sukses: *"Selamat datang di {workspace_name}!"*
- Expired: *"Undangan sudah kedaluwarsa."*
- Revoked: *"Undangan sudah dicabut."*
- Mismatch: *"Email login tidak cocok dengan email undangan."*
- Workspace/board archived: *"Papan/ruang kerja tidak tersedia saat ini."*

### List Undangan (Admin view)
- Judul: *"Undangan Aktif"*
- Kolom: *Email* | *Peran* | *Cakupan* | *Kedaluwarsa* | *Aksi*
- Aksi: *Kirim Ulang* | *Cabut*
- Empty state: *"Belum ada undangan aktif."*

---

## 13. Acceptance Criteria

- [ ] Owner/Admin workspace bisa membuat **workspace invitation** dengan role + access_scope yang valid.
- [ ] User dengan permission `board.invite_member` bisa membuat **board invitation** dengan role board + permissions_json opsional.
- [ ] User hanya bisa menerima undangan jika **email Google login cocok** dengan email invitation (lowercased compare).
- [ ] **Board invitation hanya membuka akses ke papan yang ditentukan**; worker tidak insert ke board lain dan list board disaring untuk user tersebut.
- [ ] User board-only (`limited_guest` + `assigned_boards_only`) **tidak** bisa melihat daftar board workspace, daftar anggota workspace, atau settings workspace.
- [ ] **Duplicate pending invitation** (workspace_id/board_id + email) tidak membuat data ganda; worker return 409 atau resend (sesuai kebijakan).
- [ ] **Revoked invitation** tidak bisa di-accept (cek status saat accept).
- [ ] **Expired invitation** tidak bisa di-accept.
- [ ] Setiap aksi invitation masuk `activity_logs` dalam transaksi yang sama dengan mutation.
- [ ] Invitation token **disimpan sebagai hash** (SHA-256); raw token tidak pernah di-log atau disimpan ulang.
- [ ] `mutation_id` idempotent: retry request pembuatan invitation tidak membuat duplicate row.
- [ ] Invitation yang menunjuk workspace/board **yang sudah deleted/archived** tidak bisa di-accept; pesan jelas Bahasa Indonesia.
- [ ] Tidak ada user-facing text Bahasa Inggris di seluruh flow undangan (modal, toast, error, halaman accept).
- [ ] Rate limit invitation berjalan (lihat `security.md`).
- [ ] Cron purge nanti (Tahap 15) akan mark `expired` untuk pending yang `expires_at < now()`.
