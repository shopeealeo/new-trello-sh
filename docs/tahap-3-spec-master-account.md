# Spec Tahap 3 — Master Account

> Dokumen ini adalah spesifikasi produk dan teknis untuk fitur **Master Account** New Trello.
> Tidak ada migration SQL final, API, UI, atau kode yang dibangun di Tahap 3. Seluruh isi bersifat konseptual untuk menjadi dasar Tahap 4 (D1 Database Schema), Tahap 5 (Firebase Auth + User Mapping), Tahap 6 (Permission Engine), dan Tahap 7 (Workspace & Invitation API).

---

## 1. Ringkasan

Master account adalah akun utama yang diizinkan **membuat ruang kerja (workspace)** di New Trello.

**Aturan utama:**

- Master account berbasis **email Google**; tidak ada alur register manual, login selalu via Firebase Auth Google Provider.
- **Hanya email yang terdaftar di tabel `master_accounts`** yang boleh membuat workspace.
- Saat master membuat workspace, master **otomatis menjadi `owner`** di `workspace_members` untuk workspace tersebut.
- Master account **bukan super admin global**.
- Master account **tidak otomatis bisa melihat** workspace milik master lain.
- Jika di masa depan dibutuhkan akses global lintas workspace, konsepnya **wajib dipisah** menjadi `platform_admin` (tabel terpisah, role terpisah, belum diimplementasikan di MVP).

---

## 2. Tujuan Master Account

Masalah yang diselesaikan:

1. **Mencegah user sembarang membuat workspace.** Tanpa master account, siapa pun yang punya akun Google bisa bikin workspace kosong dan spam aplikasi.
2. **Menjaga aplikasi tetap invite-only.** Master account adalah satu-satunya "pintu awal" ke ekosistem New Trello; semua user lain masuk via undangan (workspace atau board).
3. **Memberi kontrol awal kepada pemilik aplikasi.** Operator aplikasi (misal perusahaan yang deploy New Trello) menentukan siapa boleh membuat ruang kerja tanpa harus memberi hak lebih dari itu.
4. **Memisahkan hak membuat workspace dari hak mengakses semua data.** Membuat workspace adalah hak operasional; melihat semua data adalah hak audit/observasi. Keduanya tidak boleh disatukan di satu role.

---

## 3. Definisi Role Terkait

Tiga konsep yang saling berdekatan tapi **berbeda**. Jangan digabung.

### 3.1 `master_account`

- Email yang boleh **membuat workspace**.
- Terdaftar di tabel `master_accounts` (satu baris per email, status `active` atau `revoked`).
- **Bukan** anggota otomatis semua workspace.
- **Tidak** otomatis bisa melihat semua data aplikasi.
- Satu aplikasi boleh punya **beberapa** master account.
- Master bisa jadi anggota biasa di workspace master lain **hanya** jika diundang.

### 3.2 `workspace_owner`

- Pemilik satu workspace tertentu.
- Punya full control **di workspace tersebut saja**.
- Role `owner` ini ada di tabel `workspace_members` (kolom `role`).
- Secara default, user yang membuat workspace adalah `owner` workspace itu.
- `workspace_owner` bisa non-master (misal jika master pindah kepemilikan ke admin lain — lihat edge case).

### 3.3 `platform_admin` (konsep, BELUM diimplementasikan)

- Role operasional **global** untuk maintenance/observasi platform.
- Jika kelak diaktifkan, akan disimpan di tabel **terpisah** `platform_admins` (**bukan** memperluas arti `master_account`).
- Kemampuan potensial (bila suatu saat diimplementasikan):
  - Memelihara tabel `master_accounts`.
  - Memonitor `backup_runs`, `purge_runs`, system `activity_logs`.
  - Audit lintas workspace dalam mode read-only.
- **Tidak aktif di MVP.** Sampai Tahap 16, semua operasi global dilakukan via skrip CLI oleh orang yang punya akses Wrangler + Worker secret (operator).

### 3.4 Tabel Pembanding

| Aspek | `master_account` | `workspace_owner` | `platform_admin` (future) |
| --- | --- | --- | --- |
| Lingkup | Kemampuan bikin workspace | Satu workspace tertentu | Seluruh platform |
| Tabel | `master_accounts` | `workspace_members` (`role='owner'`) | `platform_admins` (belum ada) |
| Otomatis akses data? | Tidak | Ya, di workspace miliknya | Ya, read-only lintas workspace (saat aktif) |
| Aktif di MVP? | Ya | Ya | Tidak |

---

## 4. Aturan Master Account

1. Master account diidentifikasi dari **email Firebase Auth** hasil login Google.
2. Email harus **cocok persis** (case-insensitive, lowercase normalized) dengan email di `master_accounts` dengan `status='active'`.
3. Satu aplikasi bisa punya **lebih dari satu** master account.
4. Satu master account bisa membuat **lebih dari satu** workspace.
5. Master account **tidak otomatis** melihat workspace master lain. Untuk masuk, harus diundang seperti user biasa.
6. Master account boleh tetap menjadi anggota biasa (role non-owner) di workspace lain via undangan.
7. Master account **tunduk pada permission workspace/board** jika dia bukan owner workspace tersebut. Status master **tidak** override permission workspace/board milik master lain.
8. User yang **bukan master** dan **tidak punya invitation aktif** tidak boleh masuk aplikasi (Worker tolak dengan pesan: *"Akun Anda belum diundang ke aplikasi ini."*).
9. Jika user ada di `master_accounts` **dan** punya invitation aktif bersamaan, **hak login tetap valid**. Akses data di workspace/board tertentu mengikuti `workspace_members` / `board_members` / `board_permission_overrides`.
10. Penghapusan (revoke) master account dari `master_accounts` **tidak otomatis menghapus workspace** yang sudah dibuat. Workspace tetap milik owner-nya; yang hilang hanya kemampuan membuat workspace baru.

---

## 5. Alur Login Master

Flow detail untuk user yang (setelah verifikasi Worker) ternyata **master account**:

```
1. User klik tombol "Masuk dengan Google" di halaman /login.
2. Frontend memanggil Firebase Auth signInWithPopup (GoogleAuthProvider).
3. Firebase membuka popup Google, user pilih akun, login sukses.
4. Frontend memanggil firebaseUser.getIdToken() → mendapat ID token.
5. Frontend POST ke Worker endpoint GET /me (dengan header
   Authorization: Bearer <ID token>).
6. Worker memverifikasi Firebase ID token:
   - Validasi signature via JWKS Google (cache dengan ETag).
   - Validasi claim: iss, aud, exp > now, email_verified == true.
7. Worker mengambil email (lowercased) dan firebase_uid dari claim.
8. Worker mengecek tabel master_accounts:
   SELECT id FROM master_accounts
   WHERE email = ? AND status = 'active' AND revoked_at IS NULL
9. Jika ditemukan:
   - Upsert entry di tabel users (by firebase_uid, update email/display_name/photo_url).
   - Set flag is_master_account = true di response.
10. Worker menyusun response /me:
    {
      ok: true,
      data: {
        user: { id, firebase_uid, email, display_name, photo_url },
        is_master_account: true,
        can_create_workspace: true,
        visible_workspaces: [...],  // workspace yang user punya membership-nya
        platform_admin: false        // selalu false di MVP
      }
    }
11. Frontend menerima response → simpan di authStore → redirect ke /dashboard.
12. Tombol "Buat Ruang Kerja" hanya di-render jika can_create_workspace === true.
```

**Catatan penting:**

- `can_create_workspace` adalah **UX hint**. Worker tetap validasi ulang saat `POST /workspaces` dipanggil, karena status master bisa berubah antara /me dan create workspace.
- `visible_workspaces` hanya berisi workspace yang user punya row aktif di `workspace_members` (status `active`, workspace belum `deleted_at`/`archived_at`). Master tidak otomatis ikut di visible_workspaces milik master lain.

---

## 6. Alur Membuat Workspace

Flow create workspace oleh master account:

```
1. Master klik "Buat Ruang Kerja" di dashboard.
2. Frontend menampilkan modal:
   - Input: nama ruang kerja (wajib, 2–80 karakter)
   - Input: deskripsi (opsional, max 500 karakter)
3. Frontend generate:
   - workspace_id = crypto.randomUUID()
   - mutation_id = crypto.randomUUID()
4. Frontend optimistic update authStore.visible_workspaces (status='pending').
5. Frontend POST ke Worker /workspaces:
   body: {
     mutation_id,
     id: workspace_id,
     name,
     description
   }
6. Worker pipeline:
   a. Middleware: CORS + rate limit + verify ID token + load user context.
   b. Cek idempotency: apakah mutation_id sudah pernah diproses? Jika ya, return hasil sebelumnya.
   c. Cek: user.is_master_account === true (hit master_accounts live, tidak trust cache stale).
      Jika bukan master → 403 {code: 'permission_denied', message: 'Anda belum memiliki izin untuk membuat ruang kerja.'}
   d. Validasi payload (zod): UUID, name length, description length.
   e. Cek name tidak kosong & tidak duplikat di workspace yang user buat (opsional, untuk UX).
7. db.batch([
     INSERT INTO workspaces (id, name, slug, description, created_by, created_at, updated_at, server_revision) VALUES (?, ?, ?, ?, ?, ?, ?, 1),
     INSERT INTO workspace_members (id, workspace_id, user_id, role, access_scope, status, joined_at, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', 'full_workspace', 'active', ?, ?, ?),
     INSERT INTO activity_logs (..., action='workspace.created', actor_id=user.id, entity_type='workspace', entity_id=workspace_id, after_json=..., deep_link_uri=...),
     INSERT INTO realtime_outbox (..., entity_type='workspace', action='created', envelope_json=...)
   ])
8. Worker respond { ok: true, data: { workspace }, meta: { server_revision: 1 } }.
9. Frontend tandai workspace status='confirmed' di store.
10. Publisher (inline atau async) mendorong envelope ke Firebase RTDB path
    /events/{workspace_id}/_workspace/{event_id}.
11. Frontend tetap di dashboard dengan workspace baru sudah muncul.
```

**Catatan:**

- `slug` di-generate server-side dari `name` (lowercase, kebab-case, suffix acak bila bentrok).
- `workspace_id` dari frontend → konsisten dengan prinsip optimistic UI + idempotency.
- Jika validasi master gagal **setelah** frontend sudah optimistic update, frontend rollback (hapus workspace pending dari store) dan tampilkan toast Bahasa Indonesia.

---

## 7. Edge Cases

### 7.1 Email master diganti di akun Google
- Tidak mungkin dengan Google Account sendiri (email Google relatif permanen), tetapi jika user login dengan akun Google yang berbeda email: Worker akan memperlakukannya sebagai user lain. Hanya email yang ada di `master_accounts` yang punya hak master.

### 7.2 Master account dihapus dari `master_accounts`
- Status diubah ke `revoked` (soft), **tidak hard delete** di tabel, supaya audit terjaga.
- Worker cek `status='active' AND revoked_at IS NULL` saat evaluasi.
- User yang sudah login tidak otomatis logout; tapi saat dia memanggil `POST /workspaces`, Worker akan tolak dengan 403.
- Workspace yang sudah dibuat tetap aktif.

### 7.3 Master memiliki workspace aktif lalu status master dicabut
- Master tetap sebagai `owner` di workspace yang dia buat (relasi di `workspace_members`).
- Master **tidak bisa** membuat workspace baru.
- Jika ingin menghapus master sebagai owner juga, perlu:
  - Transfer ownership ke user lain via `workspace.manage_roles`, atau
  - Remove member via `workspace.remove_member` (dan workspace tetap ada tapi tanpa owner — hindari kondisi ini; UI harus memaksa transfer dulu).

### 7.4 Master belum ada di `users` tapi ada di `master_accounts`
- Saat login pertama, Worker melakukan upsert ke `users` by `firebase_uid`. Flow berjalan normal.
- Jika user gagal login (network, Firebase down), state tetap konsisten: tidak ada row `users` yang dibuat jika token gagal diverifikasi.

### 7.5 User ada invitation dan juga master account
- Keduanya valid. User login sukses.
- User bisa membuat workspace (hak master) **dan** punya membership di workspace lain (hasil accept invitation).
- Di workspace tempat dia di-invite, rolenya mengikuti invitation (misal `member`), bukan `owner`.

### 7.6 Multi-master dalam satu aplikasi
- Diizinkan. Setiap master bekerja independen; mereka **tidak otomatis** saling melihat workspace satu sama lain.
- Jika butuh kolaborasi antar-workspace milik master berbeda, mereka saling undang sebagai member biasa.

### 7.7 Master mencoba akses workspace master lain tanpa undangan
- Worker cek `workspace_members` untuk workspace tersebut.
- Master tidak ada di `workspace_members` → 403: *"Ruang kerja tidak ditemukan atau Anda tidak memiliki akses."*
- Status master **tidak** memberi bypass.

### 7.8 Master mencoba akses board (di workspace lain) tanpa membership
- Sama seperti 7.7. Worker cek `board_members` + `workspace_members`. Tidak ada → 403.

### 7.9 Master account dinonaktifkan sementara
- Gunakan `status='suspended'` (tambahan ke `active`/`revoked`) jika perlu pause sementara tanpa revoke permanen.
- Worker memperlakukan `suspended` sama dengan `revoked` untuk keputusan `can_create_workspace`.
- Reaktivasi: ubah status kembali ke `active` via CLI/script operator.

### 7.10 Firebase UID berubah tetapi email sama
- Sangat jarang, tapi mungkin jika user hapus akun Google lalu buat lagi dengan email yang sama.
- Worker mengidentifikasi master berdasarkan **email** di `master_accounts`, bukan UID.
- Saat login baru, Worker upsert `users` by `firebase_uid` baru. Row users lama tetap ada untuk audit, atau bisa di-link (kebijakan di Tahap 5).

### 7.11 Email login tidak terverifikasi (`email_verified=false`)
- Worker tolak login dengan pesan: *"Email Anda belum terverifikasi oleh Google. Silakan verifikasi dan coba lagi."*
- Google Sign-In umumnya selalu `email_verified=true` untuk akun Gmail, tapi ada edge untuk akun federated lain.

### 7.12 Workspace owner keluar dari workspace
- UI memaksa transfer ownership dulu (owner → admin lain).
- Jika owner memaksa API (seharusnya ditolak UI), Worker cek: apakah workspace masih punya owner aktif setelah dia keluar? Jika tidak, tolak dengan: *"Workspace harus memiliki minimal satu Pemilik aktif. Transfer kepemilikan terlebih dahulu."*

---

## 8. Data Model Konseptual

> **Tidak ada SQL final di sini.** Struktur kolom disiapkan sebagai acuan untuk Tahap 4. Tipe kolom, constraint, index, dan foreign key akan difinalisasi di `migrations/0001_init.sql`.

### 8.1 `master_accounts`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `email` | Email master, lowercased, unique aktif. |
| `label` | Label deskriptif opsional (contoh: "Owner Perusahaan", "Operator"). |
| `status` | Enum: `active`, `suspended`, `revoked`. |
| `created_by` | `users.id` yang menambahkan (nullable untuk seed awal dari script). |
| `created_at` | Unix millis. |
| `revoked_at` | Unix millis, nullable. |
| `revoked_by` | `users.id` yang mencabut, nullable. |
| `notes` | Catatan opsional (alasan revoke, keterangan internal). |

### 8.2 `users`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `firebase_uid` | `sub` dari Firebase ID token, unique. |
| `email` | Email dari Firebase claim, lowercased. |
| `display_name` | Nama display (dari Google profile). |
| `photo_url` | URL avatar (nullable). |
| `provider` | Selalu `'google'` di MVP. |
| `status` | Enum: `active`, `suspended`, `deleted`. |
| `last_login_at` | Unix millis, diupdate setiap `/me` sukses. |
| `created_at` | Unix millis. |
| `updated_at` | Unix millis. |

### 8.3 `workspaces`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK (dari frontend). |
| `name` | Nama workspace, 2–80 karakter. |
| `slug` | Slug unique, lowercase kebab-case. |
| `description` | Deskripsi, max 500 karakter. |
| `created_by` | `users.id` pembuat (pasti master saat create). |
| `created_at` | Unix millis. |
| `updated_at` | Unix millis. |
| `archived_at` | Unix millis nullable (arsip). |
| `deleted_at` | Unix millis nullable (soft delete). |
| `server_revision` | Integer, mulai 1. |

### 8.4 `workspace_members`

| Kolom | Deskripsi |
| --- | --- |
| `id` | UUID PK. |
| `workspace_id` | FK `workspaces.id`. |
| `user_id` | FK `users.id`. |
| `role` | Enum: `owner`, `admin`, `manager`, `member`, `viewer`, `limited_guest`. |
| `access_scope` | Enum: `full_workspace`, `assigned_boards_only`. |
| `status` | Enum: `active`, `suspended`, `removed`. |
| `joined_at` | Unix millis. |
| `created_at` | Unix millis. |
| `updated_at` | Unix millis. |

**Constraint kunci:**
- Unique `(workspace_id, user_id)` saat `status != 'removed'`.
- Harus ada minimal satu row dengan `role='owner'` dan `status='active'` per workspace yang belum `deleted_at`.

---

## 9. Activity Log yang Wajib

Setiap aksi terkait master/workspace membuat entry di `activity_logs` dalam transaksi yang sama dengan mutation.

| Action | Ketika | Payload utama |
| --- | --- | --- |
| `workspace.created` | Master berhasil membuat workspace | after: nama, slug, deskripsi |
| `workspace.updated` | Owner/admin ubah nama/deskripsi | before+after dari field yang diubah |
| `workspace.member.added` | Member baru masuk (dari accept invite) | after: role, access_scope, user_id |
| `workspace.member.role_changed` | Role member diubah | before+after role |
| `workspace.member.access_scope_changed` | access_scope diubah | before+after access_scope |
| `workspace.member.removed` | Member dikeluarkan | before: role, access_scope |
| `workspace.archived` | Workspace diarsipkan | — |
| `workspace.restored` | Workspace dipulihkan dari arsip | — |
| `workspace.deleted` | Soft delete workspace | before: snapshot ringkas |
| `system.master.added` | Master account baru ditambahkan (via skrip) | payload: email (masked partial), label |
| `system.master.revoked` | Master account dicabut | payload: email (masked), alasan |
| `system.master.suspended` | Master account dinonaktifkan sementara | payload: email (masked) |

### Contoh user-facing summary Bahasa Indonesia

- *"Ruang kerja dibuat oleh {actor_name}."*
- *"{actor_name} mengundang {target_email} ke ruang kerja."*
- *"{actor_name} mengubah peran {target_name} menjadi Admin."*
- *"{actor_name} mengubah cakupan akses {target_name} menjadi Hanya Papan yang Diberikan."*
- *"{actor_name} mengeluarkan {target_name} dari ruang kerja."*
- *"{actor_name} mengarsipkan ruang kerja."*
- *"Akun master baru ditambahkan oleh operator."* (system event; actor_name = 'Sistem')

---

## 10. Pesan UI Bahasa Indonesia

Contoh string user-facing yang wajib dalam Bahasa Indonesia:

- **Tombol login**: *"Masuk dengan Google"*
- **Error belum diundang**: *"Akun Anda belum diundang ke aplikasi ini."*
- **Error bukan master**: *"Anda belum memiliki izin untuk membuat ruang kerja."*
- **Tombol buat workspace**: *"Buat Ruang Kerja"*
- **Sukses create workspace**: *"Ruang kerja berhasil dibuat."*
- **Error permission umum**: *"Akses ditolak."*
- **Error sesi**: *"Sesi login tidak valid."*
- **Error email bukan master**: *"Email Anda belum terdaftar sebagai akun master."*
- **Placeholder input nama**: *"Nama ruang kerja"*
- **Placeholder deskripsi**: *"Deskripsi (opsional)"*
- **Konfirmasi arsipkan**: *"Arsipkan ruang kerja ini? Anda dapat memulihkannya nanti."*
- **Konfirmasi hapus**: *"Hapus ruang kerja ini? Semua papan dan kartu akan ikut terhapus."*

---

## 11. Acceptance Criteria

- [ ] User dengan email terdaftar di `master_accounts` (status `active`) bisa login dan mendapat `is_master_account=true`.
- [ ] User master bisa membuat ruang kerja via `POST /workspaces`.
- [ ] User master otomatis menjadi `owner` (`workspace_members.role='owner'`) di ruang kerja yang dia buat, dengan `access_scope='full_workspace'`.
- [ ] User non-master tanpa invitation aktif ditolak login dengan pesan *"Akun Anda belum diundang ke aplikasi ini."*.
- [ ] Master tidak otomatis bisa melihat workspace master lain (tidak ada row di `workspace_members` untuk workspace tersebut).
- [ ] Worker **memverifikasi Firebase ID token** setiap request protected (JWKS).
- [ ] Worker **mengecek `master_accounts.status='active'`** sebelum create workspace, tidak hanya trust flag dari /me.
- [ ] `Activity_Logs` entry `workspace.created` dibuat dalam transaksi yang sama dengan insert workspace + workspace_members.
- [ ] `realtime_outbox` entry dibuat dalam transaksi yang sama.
- [ ] Master yang status-nya di-revoke tidak bisa membuat workspace baru, tapi workspace lama tetap aktif.
- [ ] `mutation_id` idempotent: kirim ulang request yang sama tidak membuat workspace duplikat.
- [ ] Tidak ada teks user-facing Bahasa Inggris di seluruh flow master (login, create workspace, error).
- [ ] Master account **tidak** punya permission `platform_admin` (platform_admin belum ada di MVP).
- [ ] Email login tidak terverifikasi ditolak.
- [ ] `can_create_workspace` di response `/me` hanya `true` jika user master aktif **dan** tidak ada platform-level restriction.
