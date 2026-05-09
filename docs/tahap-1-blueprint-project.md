# Tahap 1 — Blueprint Project New Trello

> Dokumen ini adalah cetak biru (blueprint) master untuk aplikasi **New Trello**.
> Tahap 1 **tidak** mengimplementasikan fitur. Yang dibuat hanya fondasi repository, struktur folder, dan rencana pengembangan bertahap sampai production-ready.

---

## 1. Ringkasan Produk

**New Trello** adalah web app manajemen proyek real-time bergaya Kanban yang mengambil inspirasi dari Trello dan Cicle, tetapi dirancang ulang dengan prinsip-prinsip berikut:

- **Akses terkontrol secara ketat.** Tidak semua orang bisa membuat workspace; hanya master account yang terdaftar. User lain hanya bisa masuk jika diundang.
- **Undangan bisa sempit atau luas.** Owner/Admin bisa mengundang user ke seluruh workspace, atau hanya ke board tertentu. User yang diundang ke board saja tidak akan melihat board lain.
- **Permission yang granular.** Setiap aksi di dalam board (membuat card, memindahkan card, upload attachment, dsb.) dikontrol oleh permission yang dicek di sisi server.
- **Audit trail lengkap.** Setiap mutation menulis entri ke activity log sehingga perubahan bisa ditelusuri.
- **Real-time tanpa mengorbankan source of truth.** D1 adalah sumber data utama; Firebase RTDB hanya digunakan untuk signaling event.
- **Optimistic UI.** Drag-and-drop dan interaksi cepat tidak menunggu server, dengan rollback otomatis bila gagal.
- **UI dalam Bahasa Indonesia.** Seluruh antarmuka pengguna menggunakan Bahasa Indonesia.

---

## 2. Target User

| Segmen | Deskripsi |
| --- | --- |
| **Tim internal (primary)** | Tim kecil sampai menengah yang butuh manajemen proyek Kanban dengan kontrol akses ketat. |
| **Manajer proyek** | Membutuhkan visibility penuh, audit log, dan kontrol permission per anggota. |
| **Kolaborator eksternal / klien** | Hanya perlu akses ke board tertentu, tidak boleh melihat board internal lainnya. |
| **Administrator workspace** | Bertugas mengatur role, mengundang member, memonitor aktivitas, dan membuat backup. |
| **Owner/founder** | Punya kontrol penuh, bisa menunjuk admin lain, dan melihat semua data. |

---

## 3. Masalah yang Ingin Diselesaikan

| Masalah | Bagaimana New Trello menyelesaikannya |
| --- | --- |
| Trello tradisional memungkinkan siapa saja membuat workspace, sulit dikontrol untuk organisasi. | Hanya **master account** yang boleh membuat workspace. |
| Undangan kolaborator eksternal sering membocorkan seluruh isi workspace. | Undangan bisa dibatasi ke **board tertentu** saja. |
| Permission sering hanya dicek di frontend, bisa di-bypass. | Permission selalu dicek di **Cloudflare Worker** sebelum mutation dieksekusi. |
| Audit log jarang lengkap; perubahan sulit ditelusuri. | Setiap mutation wajib menulis `activity_logs` dalam transaksi yang sama. |
| Real-time sering berbenturan dengan konsistensi data. | D1 tetap source of truth; RTDB hanya signaling, frontend selalu reconcile dengan data dari Worker. |
| UI berbahasa Inggris menyulitkan tim lokal. | Seluruh teks user-facing dalam Bahasa Indonesia. |
| Drag-and-drop yang menunggu server terasa lambat. | Optimistic UI dengan rollback on failure. |
| Backup dan retensi data sering diabaikan. | Cron Trigger otomatis: backup bulanan ke Google Sheets + purge data lama. |

---

## 4. Diferensiasi dari Trello dan Cicle

| Aspek | Trello | Cicle | **New Trello** |
| --- | --- | --- | --- |
| Pembuatan workspace | Terbuka untuk semua | Terbuka untuk semua | Hanya **master account** |
| Undangan board-only | Tidak native | Terbatas | Native & first-class |
| Permission granular per board | Terbatas | Terbatas | Lengkap + override per user |
| Activity log | Ada tapi ringkas | Ada | Lengkap + deep link + user-facing Bahasa Indonesia |
| Realtime | Proprietary | Proprietary | Firebase RTDB **signaling** + D1 source of truth |
| Arsitektur | Monolit cloud | Cloud | **Edge-first** (Cloudflare Workers + D1) |
| Bahasa antarmuka | English-first | English-first | **Bahasa Indonesia-first** |
| Kontrol backup | Export manual | Export manual | Otomatis via Cron ke Google Sheets |
| Media storage | Internal | Internal | ImgBB primary + ImageKit fallback (metadata di D1) |

**Intinya:** New Trello bukan clone Trello. Ia adalah Trello yang dirakit ulang dengan penekanan pada **kontrol akses perusahaan**, **auditability**, dan **kecepatan edge runtime**, dengan UX berbahasa Indonesia.

---

## 5. Arsitektur Teknis

### 5.1 Diagram Aliran Tinggi

```
┌─────────────────────────┐
│    Browser / PWA        │
│    SvelteKit + Tailwind │
└────────────┬────────────┘
             │ 1. Firebase Auth (Google)
             │ 2. Fetch API + Authorization: Bearer <ID token>
             │
             ▼
┌─────────────────────────┐          ┌──────────────────────────┐
│  Cloudflare Worker API  │◀────────▶│   Cloudflare D1          │
│  (Hono.js routing)      │  SQL     │   (source of truth)      │
│  - verify ID token      │          │   - users, workspaces,   │
│  - permission check     │          │     boards, lists, cards │
│  - mutation + activity  │          │   - activity_logs        │
│    log (transaksi)      │          │   - invitations          │
│  - publish event        │          │   - realtime_outbox      │
│    envelope             │          │   - attachments metadata │
└────────────┬────────────┘          └──────────────────────────┘
             │
             │ Publish envelope
             ▼
┌─────────────────────────┐
│  Firebase Realtime DB   │  ◀───── Frontend subscribe per board
│  (SIGNALING ONLY)       │         + reconcile via Worker fetch
│  /events/{ws}/{board}/  │
└─────────────────────────┘

┌─────────────────────────┐          ┌──────────────────────────┐
│  Cloudflare Worker      │          │  External Services       │
│  Cron Triggers          │─────────▶│  - Google Sheets (backup)│
│  - monthly backup       │          │  - ImgBB (upload primary)│
│  - data purge           │          │  - ImageKit (fallback)   │
└─────────────────────────┘          └──────────────────────────┘
```

### 5.2 Prinsip Arsitektur

1. **D1 adalah satu-satunya source of truth.** Tidak ada state kritis di RTDB.
2. **Worker adalah satu-satunya jalan menulis ke D1.** Frontend tidak pernah akses D1 langsung.
3. **Firebase Auth hanya untuk identitas.** Otorisasi (siapa boleh apa) ada di Worker, bukan di Firebase.
4. **RTDB hanya untuk signaling.** Frontend tidak percaya penuh pada payload RTDB; event envelope digunakan untuk memberi tahu "ada perubahan, fetch ulang area X", tapi dengan metadata yang cukup untuk optimistic patch.
5. **Edge-first.** Semua backend di Cloudflare Workers, latensi rendah ke pengguna global.
6. **Stateless server.** Session minimal; Worker memverifikasi ID token setiap request (dengan cache JWKS).

---

## 6. Struktur Repository

```
new-trello/
├── apps/
│   ├── web/                       # SvelteKit frontend (Tahap 9+)
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   ├── lib/
│   │   │   │   ├── components/
│   │   │   │   ├── stores/
│   │   │   │   ├── api/
│   │   │   │   ├── auth/
│   │   │   │   ├── realtime/
│   │   │   │   └── i18n/
│   │   │   └── app.html
│   │   ├── static/
│   │   ├── svelte.config.js
│   │   ├── vite.config.ts
│   │   ├── tailwind.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   │
│   └── worker/                    # Cloudflare Worker (Tahap 5+)
│       ├── src/
│       │   ├── index.ts           # entrypoint
│       │   ├── routes/            # API routes (hono.js)
│       │   ├── middleware/        # auth, permission, cors, ratelimit
│       │   ├── services/
│       │   │   ├── auth.ts
│       │   │   ├── permission.ts
│       │   │   ├── activityLog.ts
│       │   │   ├── realtime.ts
│       │   │   ├── upload.ts
│       │   │   └── backup.ts
│       │   ├── db/
│       │   │   ├── client.ts
│       │   │   └── queries/
│       │   ├── cron/              # handlers untuk cron triggers
│       │   └── utils/
│       ├── wrangler.toml
│       ├── tsconfig.json
│       └── package.json
│
├── packages/
│   └── shared/                    # Shared types (Tahap 2/3+)
│       ├── src/
│       │   ├── types/             # User, Workspace, Board, Card, dll
│       │   ├── permissions/       # permission keys enum
│       │   ├── events/            # event envelope types
│       │   ├── constants/
│       │   └── validators/
│       ├── tsconfig.json
│       └── package.json
│
├── migrations/                    # D1 SQL migrations (Tahap 4+)
│   └── 0001_init.sql
│
├── scripts/                       # Utility scripts
│   ├── seed-master-accounts.ts
│   ├── run-migrations.sh
│   ├── backup-to-sheets.ts
│   └── purge-expired-data.ts
│
├── docs/                          # Dokumentasi teknis
│   ├── tahap-1-blueprint-project.md
│   ├── tahap-1-audit-repository.md
│   └── (tahap-2, tahap-3, ... akan ditambah)
│
├── .kiro/
│   └── steering/                  # Kiro steering files (Tahap 2)
│
├── .env.example
├── .gitignore
├── package.json                   # Root monorepo (npm workspaces)
└── README.md
```

---

## 7. Model Akses User

### 7.1 Hierarki Role

```
MASTER (hardcoded di tabel master_accounts)
  │
  ├── membuat → WORKSPACE
  │               │
  │               ├── OWNER        (pembuat workspace)
  │               ├── ADMIN        (kelola workspace & board)
  │               ├── MANAGER      (kelola board yang ditugaskan)
  │               ├── MEMBER       (kontribusi reguler)
  │               ├── VIEWER       (read-only workspace)
  │               └── LIMITED_GUEST (internal role, user board-only invite)
  │
  └── (tidak otomatis ikut role di workspace lain)
```

### 7.2 Aturan Kunci

1. **Hanya master account** yang boleh membuat workspace.
2. **User biasa** tidak bisa melihat aplikasi sebelum diundang.
3. **Workspace invite** memberi akses ke workspace dengan role tertentu.
4. **Board invite** memberi akses hanya ke board tertentu; internal user dibuat sebagai `LIMITED_GUEST` di workspace tapi UI/API memblokir board lain.
5. **Permission board** bisa override role workspace (misal user MEMBER tapi di board tertentu diangkat jadi board admin, atau dibatasi jadi viewer).
6. **Deny by default**: jika tidak ada permission yang cocok, aksi ditolak.
7. **Semua permission dicek di Worker.** Frontend hanya menyembunyikan tombol sebagai hint UX.
8. **Setiap perubahan permission** ditulis ke `activity_logs`.

### 7.3 Daftar Permission di Dalam Board (minimal)

Teks permission akan ditampilkan dalam Bahasa Indonesia di UI; key-nya dalam Bahasa Inggris.

| Key (Bahasa Inggris) | Label UI (Bahasa Indonesia) |
| --- | --- |
| `board.view` | Melihat papan |
| `card.create` | Membuat kartu |
| `card.edit` | Mengedit kartu |
| `card.move` | Memindahkan kartu |
| `card.delete` | Menghapus kartu |
| `card.archive` | Mengarsipkan kartu |
| `card.restore` | Memulihkan kartu |
| `card.comment` | Mengomentari kartu |
| `card.attachment.upload` | Mengunggah lampiran |
| `card.assign` | Menugaskan anggota |
| `card.label.manage` | Mengatur label |
| `card.duedate.set` | Mengatur tenggat |
| `list.create` | Membuat daftar |
| `list.rename` | Mengganti nama daftar |
| `list.move` | Memindahkan daftar |
| `list.archive` | Mengarsipkan daftar |
| `list.delete` | Menghapus daftar |
| `board.invite` | Mengundang anggota ke papan |
| `board.activity.view` | Melihat aktivitas papan |
| `board.export` | Mengekspor papan |

---

## 8. Alur Login Google

```
1. User buka web app → halaman "Masuk dengan Google".
2. Klik tombol "Masuk dengan Google".
3. SvelteKit memanggil Firebase Auth → signInWithPopup (Google Provider).
4. Setelah sukses, frontend panggil firebaseUser.getIdToken().
5. Frontend POST /auth/session ke Cloudflare Worker
   dengan header Authorization: Bearer <id_token>.
6. Worker:
   a. verifyIdToken via JWKS Google / Firebase Admin.
   b. Ambil email, uid, name, picture dari token.
   c. Cek apakah email ada di master_accounts, workspace_members,
      board_members, atau invitations (status='pending').
   d. Jika tidak ada → return 403 dengan pesan:
      "Akun Anda belum diundang ke aplikasi ini."
   e. Jika ada → upsert record di tabel users,
      link master_account_id / membership, return user profile.
7. Frontend terima profil → simpan di store, redirect ke /dashboard.
8. Setiap request berikutnya tetap mengirim ID token
   (auto-refresh via Firebase SDK).
```

---

## 9. Alur Master Account

```
1. Saat bootstrap, MASTER_ACCOUNT_EMAILS dari env dibaca script seed.
2. Script seed menulis entri ke tabel master_accounts:
   - id (uuid dari frontend/seed script)
   - email
   - added_at
3. Saat user login, Worker cek apakah email ada di master_accounts.
   - Jika ya → flag is_master = true.
4. Hanya user dengan is_master = true yang:
   - melihat tombol "Buat Workspace Baru",
   - bisa memanggil POST /workspaces (server double-check).
5. Saat master membuat workspace:
   a. Worker insert row ke workspaces (id = UUID dari frontend).
   b. Insert row ke workspace_members (role = 'owner', user_id = master).
   c. Insert activity_logs (action = 'workspace.created').
   d. Publish event envelope workspace.created ke RTDB.
6. Master account bisa ditambah/dihapus manual lewat script CLI.
```

---

## 10. Alur Invite Workspace

```
1. Owner/Admin di UI workspace: klik "Undang anggota".
2. Modal Bahasa Indonesia:
   - Email Gmail undangan
   - Peran (Admin/Manager/Member/Viewer)
   - Access scope (semua board / board tertentu saja)
   - Pesan opsional
3. Frontend generate invitation_id (UUID).
4. POST /workspaces/:id/invitations
   body: { invitation_id, email, role, access_scope, message }
5. Worker:
   a. Verifikasi ID token.
   b. Cek permission (user harus owner/admin di workspace).
   c. Insert invitations (status='pending', expires_at).
   d. Insert activity_logs (action='workspace.invite.sent').
   e. Opsional: kirim email undangan via SendGrid / Resend (Tahap 15+).
   f. Publish event envelope invitation.created.
6. User yang diundang menerima link /invitations/accept?token=xxx.
7. Saat klik link → diarahkan login Google dengan email target.
8. Setelah login, Worker match email → invitations pending:
   a. Update invitations.status='accepted'.
   b. Insert workspace_members.
   c. Insert activity_logs (action='workspace.invite.accepted').
   d. Publish event envelope member.joined.
9. User masuk ke workspace dengan role yang ditentukan.
```

---

## 11. Alur Invite Board

```
1. Owner/Admin/Board Admin klik "Undang ke papan ini".
2. Modal:
   - Email Gmail
   - Apakah user baru atau user existing
   - Level akses: hanya papan ini
   - Permission override (opsional)
3. Frontend generate invitation_id (UUID).
4. POST /boards/:id/invitations
   body: { invitation_id, email, permission_overrides? }
5. Worker:
   a. Verify token + permission board.invite.
   b. Insert invitations (scope='board', board_id, status='pending').
   c. Insert activity_logs (action='board.invite.sent').
   d. Publish event envelope.
6. User klik link → login Google.
7. Worker:
   a. Jika user belum ada di workspace → insert sebagai LIMITED_GUEST.
   b. Insert board_members (role='member' atau sesuai override).
   c. Insert board_permission_overrides jika ada.
   d. Update invitations.status='accepted'.
   e. Insert activity_logs (action='board.invite.accepted').
8. User login:
   - UI hanya menampilkan board yang di-grant.
   - API menolak akses ke board lain.
   - /workspaces/:id/boards hanya return board yang user punya akses.
```

---

## 12. Alur Board-Level Permission

```
Evaluasi permission untuk aksi X pada board B oleh user U:

1. Cek apakah U ada di board_members untuk board B.
   - Jika tidak → cek workspace_members, kecuali U = LIMITED_GUEST (tolak).
   - Jika tidak ada keduanya → tolak (403).

2. Dapatkan effective_role:
   a. Ambil role dari board_members.
   b. Jika tidak ada role spesifik board, ambil dari workspace_members.

3. Ambil default permission dari role (role_permission_map).

4. Ambil override dari board_permission_overrides
   (user_id = U, board_id = B).

5. Merge:
   - Override deny → selalu menang.
   - Override allow → override default role.
   - Default role → fallback.

6. Jika action X tidak ada di effective permission → tolak.

7. Jika ada → eksekusi mutation + activity log + publish event.

Catatan:
- LIMITED_GUEST di workspace tidak memberi akses otomatis; akses murni
  dari board_members.
- Hierarki: MASTER > OWNER > ADMIN > MANAGER > MEMBER > VIEWER.
- VIEWER default read-only; tidak punya permission tulis apa pun.
```

---

## 13. Rencana Database Utama (D1)

> Ini rencana, **bukan** schema final. Schema final akan ditulis di Tahap 4.

Tabel yang direncanakan:

| Tabel | Tujuan |
| --- | --- |
| `master_accounts` | Email yang boleh membuat workspace |
| `users` | Profil user hasil login Firebase |
| `workspaces` | Workspace top-level |
| `workspace_members` | Relasi user ↔ workspace + role + access_scope |
| `boards` | Board di dalam workspace |
| `board_members` | Relasi user ↔ board + role board-level |
| `board_permission_overrides` | Override permission per user per board |
| `invitations` | Undangan workspace-level atau board-level |
| `lists` | Kolom Kanban dalam board |
| `cards` | Kartu dalam list |
| `card_assignees` | Assignee kartu (many-to-many) |
| `labels` | Label per board |
| `card_labels` | Relasi card ↔ label |
| `card_comments` | Komentar kartu |
| `attachments` | Metadata file (url, provider, size) |
| `activity_logs` | Audit trail |
| `realtime_outbox` | Antrian event sebelum publish ke RTDB |
| `backup_runs` | Catatan eksekusi cron backup |
| `purge_runs` | Catatan eksekusi cron purge |

Konvensi yang akan ditetapkan di Tahap 4:

- PK = `TEXT` berisi UUID v4 dari frontend.
- Timestamp = `INTEGER` unix millis (created_at, updated_at, deleted_at).
- Soft delete via `deleted_at IS NOT NULL`.
- `position` untuk list/card memakai **fractional indexing** (TEXT) agar reorder tidak memicu bulk update.
- Index wajib pada foreign key dan kolom query-hot.
- Prepared statements di semua query Worker.

---

## 14. Rencana Realtime Event Envelope

Firebase RTDB **hanya** menyimpan event envelope, bukan state.

Struktur path:

```
/events/{workspace_id}/{board_id}/{event_id}
```

Struktur envelope (rencana, bukan implementasi):

```jsonc
{
  "event_id": "uuid-v4",
  "event_type": "card.moved",
  "actor_id": "user-uuid",
  "workspace_id": "ws-uuid",
  "board_id": "board-uuid",
  "resource_type": "card",
  "resource_id": "card-uuid",
  "payload": {
    "from_list_id": "...",
    "to_list_id": "...",
    "new_position": "a0|c",
    "version": 42
  },
  "created_at": 1715251200000,
  "schema_version": 1
}
```

Aturan:

- Event envelope berisi cukup metadata agar frontend bisa **optimistic patch**, tapi frontend **wajib reconcile** dengan Worker jika terjadi konflik.
- Setiap envelope punya `schema_version`; client lama yang tidak kenal versi baru harus fallback ke refetch.
- Envelope lama (> 24 jam) dibersihkan oleh cron.
- RTDB security rules: write hanya dari Worker (via service account), read hanya untuk member board.
- Worker menulis event ke `realtime_outbox` (D1) dalam transaksi yang sama dengan mutation, lalu publisher terpisah (Durable Object atau job periodik) mengirim ke RTDB. Tujuan: at-least-once delivery, idempotent via `event_id`.

---

## 15. Rencana Optimistic UI

Untuk drag-and-drop Kanban dan interaksi cepat:

```
1. User drag card dari List A ke List B.
2. Frontend generate action_id (UUID), new_position (fractional).
3. Svelte store langsung update state lokal:
   - card.list_id = List B
   - card.position = new_position
   - status = 'pending'
4. Fetch POST /boards/:id/cards/:card_id/move
   body: { action_id, from_list_id, to_list_id, new_position, version }
5. Paralel: frontend subscribe RTDB, jika event card.moved tiba dari user
   lain sebelum respon kita datang, reconcile.
6. Worker:
   a. Verify + permission check.
   b. Update cards dalam transaksi (cek version untuk optimistic lock).
   c. Insert activity_logs.
   d. Insert realtime_outbox.
   e. Commit transaksi.
   f. Publish event.
7. Respon sukses → frontend tandai status = 'confirmed'.
8. Respon gagal (permission denied / version conflict):
   a. Rollback state lokal ke versi sebelum drag.
   b. Tampilkan toast Bahasa Indonesia:
      - "Anda tidak memiliki izin untuk memindahkan kartu ini."
      - "Kartu ini sudah dipindahkan pengguna lain, silakan coba lagi."
9. Retry queue untuk offline: mutation pending disimpan di IndexedDB,
   diulang saat koneksi kembali (dengan action_id yang sama agar idempotent).
```

---

## 16. Rencana Activity Log

Setiap mutation **wajib** menulis entri ke `activity_logs` **dalam transaksi yang sama**. Tidak ada pengecualian.

Struktur kolom yang direncanakan:

| Kolom | Tipe | Catatan |
| --- | --- | --- |
| `id` | TEXT (UUID) | PK |
| `workspace_id` | TEXT | Nullable untuk event platform-level |
| `board_id` | TEXT | Nullable untuk event workspace-level |
| `actor_id` | TEXT | User yang melakukan |
| `action` | TEXT | Enum: `workspace.created`, `card.moved`, `member.invited`, dsb. |
| `resource_type` | TEXT | `workspace`, `board`, `list`, `card`, `member`, `invitation`, `attachment` |
| `resource_id` | TEXT | ID resource terkait |
| `payload_json` | TEXT | JSON: before/after untuk audit |
| `ip_address` | TEXT | Dari CF-Connecting-IP |
| `user_agent` | TEXT | Untuk forensics |
| `created_at` | INTEGER | Unix millis |

Aturan tambahan:

- UI user-facing menampilkan activity log dalam **Bahasa Indonesia** (contoh: "Andi memindahkan kartu *Desain landing page* dari **Sedang Dikerjakan** ke **Selesai**").
- Setiap entri punya deep link ke resource terkait (misal `/w/{ws}/b/{board}?highlight={card_id}`).
- Command Center (Tahap 13) membaca activity log untuk global activity feed.
- Log tidak pernah dihapus oleh user; cron purge hanya mengarsipkan log > 12 bulan ke Google Sheets.

---

## 17. Rencana Media Upload

### 17.1 Flow Upload

```
1. User pilih file di UI card (max size divalidasi client-side).
2. Frontend POST multipart ke Worker /uploads
   body: file, card_id, action_id (UUID).
3. Worker:
   a. Verify token + permission card.attachment.upload.
   b. Validasi: MIME type whitelist, size <= limit, sanitize filename.
   c. TRY: upload ke ImgBB dengan API key dari env.
      - Sukses → simpan metadata di attachments
        (provider='imgbb', url, delete_url, size, mime).
      - Gagal (timeout/error) → fallback ke ImageKit.
   d. TRY fallback: upload ke ImageKit.
      - Sukses → simpan metadata (provider='imagekit', url, file_id).
      - Gagal → return error Bahasa Indonesia:
        "Unggahan gagal, silakan coba lagi."
   e. Insert activity_logs (action='card.attachment.uploaded').
   f. Publish event envelope.
4. Frontend terima metadata → tampilkan thumbnail.
```

### 17.2 Metadata di D1

Attachment metadata **selalu** disimpan di D1. Tabel `attachments` jadi authoritative list; ImgBB/ImageKit hanya penyimpanan binary.

### 17.3 Keamanan

- API key ImgBB dan ImageKit **tidak pernah** dikirim ke frontend.
- Worker act as proxy.
- File dengan ekstensi berbahaya (.exe, .bat, script aktif) ditolak.
- Ukuran max awal: 10 MB (bisa dinaikkan per plan nanti).
- Virus scan opsional di tahap lanjut (pakai Cloudflare R2 + scanner eksternal).

---

## 18. Rencana Backup dan Purge

### 18.1 Backup Bulanan (Google Sheets)

```
Cron: "0 2 1 * *"  # setiap tanggal 1 pukul 02:00 UTC

Cloudflare Worker Cron handler:
1. Buat entry backup_runs (status='running').
2. Untuk setiap workspace aktif:
   a. Export snapshot: workspaces, boards, lists, cards, members, activity_logs.
   b. Format CSV → append ke Google Sheets via Service Account.
   c. Satu spreadsheet per workspace, satu sheet per tabel.
3. Update backup_runs (status='success' / 'failed', duration_ms, rows_exported).
4. Insert activity_logs (action='system.backup.completed').
```

### 18.2 Purge Data Lama

```
Cron: "0 3 * * 0"  # setiap Minggu pukul 03:00 UTC

Retention policy (awal):
- activity_logs > 12 bulan → arsip ke Google Sheets lalu hapus.
- realtime_outbox events > 7 hari & sudah published → hapus.
- invitations expired > 90 hari → hapus.
- soft-deleted cards > 30 hari → hard delete + hapus attachment binary.
- soft-deleted boards > 90 hari → hard delete cascade.

Handler:
1. Insert purge_runs (status='running').
2. Jalankan query delete batch (batch size untuk menghindari timeout).
3. Update purge_runs (rows_deleted, duration_ms, status).
4. Insert activity_logs (action='system.purge.completed').
```

### 18.3 Reliability

- Backup gagal → retry otomatis 24 jam berikutnya (max 3x).
- Notifikasi ke master account via email kalau backup 3x gagal berturut-turut (Tahap 15+).

---

## 19. Rencana UI/UX Bahasa Indonesia

### 19.1 Prinsip Desain

- **Bersih, modern, berjenjang.** Tipografi jelas, spacing cukup, shadow minimal.
- **Tailwind sebagai fondasi**; komponen custom dengan konvensi konsisten.
- **Responsive**: desktop-first (karena manajemen proyek biasanya desktop), tapi mobile usable.
- **Dark mode** (Tahap 10+).
- **Aksesibilitas**: keyboard navigation untuk drag-and-drop, ARIA label Bahasa Indonesia, kontras WCAG AA.

### 19.2 Konvensi Terminologi Bahasa Indonesia

| Istilah Inggris | Istilah Indonesia yang digunakan |
| --- | --- |
| Workspace | Ruang kerja |
| Board | Papan |
| List / Column | Daftar |
| Card | Kartu |
| Member | Anggota |
| Invite / Invitation | Undangan |
| Role | Peran |
| Permission | Izin |
| Activity log | Riwayat aktivitas |
| Audit log | Catatan audit |
| Attachment | Lampiran |
| Comment | Komentar |
| Label | Label |
| Due date | Tenggat |
| Archive | Arsip |
| Restore | Pulihkan |
| Owner | Pemilik |
| Admin | Administrator |
| Viewer | Pembaca |
| Sign in | Masuk |
| Sign out | Keluar |
| Search | Cari |
| Export | Ekspor |
| Dashboard | Dasbor |
| Settings | Pengaturan |
| Notifications | Notifikasi |
| Empty state | (gunakan kalimat kontekstual) |

### 19.3 Contoh String Bahasa Indonesia

- Tombol login: **"Masuk dengan Google"**
- Error belum diundang: **"Akun Anda belum diundang ke aplikasi ini."**
- Empty state dasbor: **"Anda belum memiliki ruang kerja. Hubungi administrator untuk mendapatkan undangan."**
- Empty state board: **"Belum ada daftar. Klik *Tambah daftar* untuk memulai."**
- Tombol modal: **"Undang anggota"**, **"Simpan perubahan"**, **"Batalkan"**
- Toast error: **"Anda tidak memiliki izin untuk melakukan tindakan ini."**
- Konfirmasi delete: **"Apakah Anda yakin ingin menghapus papan ini? Tindakan ini tidak dapat dibatalkan."**

### 19.4 PWA

Aplikasi akan siap diinstall sebagai PWA di Google Chrome:

- `manifest.json` dengan nama "New Trello", ikon, theme color.
- Service Worker dengan strategi cache:
  - **Shell** (app shell, CSS, JS) → stale-while-revalidate.
  - **API** → network-first, fallback ke IndexedDB cache saat offline.
  - **Images** → cache-first dengan expiration.
- Tombol "Install aplikasi" di menu user.

---

## 20. Daftar Fase Pengembangan (Tahap 2 sampai Tahap 16)

### Tahap 2 — Kiro Steering Files
Membuat file steering di `.kiro/steering/` untuk memberi panduan tetap ke agen Kiro tentang produk, stack, konvensi, permission, activity log, event envelope, optimistic UI, media upload, keamanan, i18n, coding conventions, build/deploy, dan peta tahap. Tujuannya agar pengembangan selanjutnya konsisten.

### Tahap 3 — Product Spec: Master Account, Invite, Permission
Menulis spesifikasi produk mendalam untuk tiga fitur inti: master account, sistem undangan (workspace + board), dan model permission. Termasuk decision tree, flow error, dan edge case.

### Tahap 4 — D1 Database Schema
Merancang dan menulis migration SQL pertama. Semua tabel inti, index, constraint, dan trigger (jika dibutuhkan). Memvalidasi dengan query contoh. Menulis script `wrangler d1 migrations apply`.

### Tahap 5 — Firebase Auth Verification dan User Mapping
Scaffolding Worker dengan Hono.js. Implementasi verifikasi Firebase ID token (JWKS), middleware auth, endpoint `/auth/session`, mapping user ke tabel `users` + `master_accounts` + `invitations`. Belum ada permission engine, tapi auth dasar jalan.

### Tahap 6 — Permission Engine
Membangun service permission di Worker: evaluasi role + override + action map. Middleware permission check dengan helper `requirePermission(action, context)`. Unit test untuk matriks role × action.

### Tahap 7 — Workspace dan Invitation API
Endpoint: create workspace (master only), list workspace, invite ke workspace, accept invitation, list members, change role, revoke invite. Semua pakai permission engine dan activity log.

### Tahap 8 — Board dan Board-Scoped Invite API
Endpoint: create board, list board (difilter akses), update board, archive, invite ke board (LIMITED_GUEST flow), set board permission override, list board members.

### Tahap 9 — Frontend Auth dan Protected Layout
Scaffold SvelteKit + Tailwind. Halaman login, handler Firebase Auth, store user, protected layout yang redirect kalau belum login, fetch `/auth/session` di awal. Halaman "Akun Anda belum diundang". Komponen top bar + sidebar dasar.

### Tahap 10 — Workspace, Board, Member, dan Invite UI
UI: daftar workspace, buat workspace (master only), daftar board, daftar anggota, modal undangan workspace, modal undangan board, halaman pengaturan peran, halaman pengaturan izin per board.

### Tahap 11 — Kanban MVP Optimistic UI
Halaman board: drag-and-drop list + card dengan library `svelte-dnd-action` atau sejenis. Optimistic UI dengan rollback. CRUD card dasar (judul, deskripsi singkat). Belum ada attachment/komentar/label.

### Tahap 12 — Realtime Event Envelope dan Outbox
Implementasi `realtime_outbox` di D1, publisher ke RTDB (via Worker atau Durable Object). Frontend subscribe RTDB per board, reconcile via fetch. Sync multi-tab.

### Tahap 13 — Activity Log dan Command Center
UI activity log per board + global. Command Center (cmd+K) untuk navigate cepat, search resource, jalankan action umum. Semua entry log bilingual-ready tapi default Bahasa Indonesia.

### Tahap 14 — Media Upload ImgBB dan ImageKit Fallback
Endpoint upload di Worker, fallback logic, metadata attachments, UI untuk attach file di card, preview image, delete attachment.

### Tahap 15 — Cron Backup, Google Sheets Export, dan Data Retention
Cron Triggers: backup bulanan ke Google Sheets, purge mingguan. Service Google Sheets via service account. Tabel `backup_runs` dan `purge_runs`. UI read-only untuk master account melihat status backup.

### Tahap 16 — Testing, Security Review, dan Deployment
Setup Vitest untuk Worker, Playwright untuk E2E frontend. Security review checklist: token verification, CORS, rate limiting, input validation, SQL injection audit, upload validation, Firebase RTDB rules. Dokumentasi deploy: Pages + Workers + Firebase Hosting. Release v1.0.

---

## Lampiran A — Catatan Lingkungan Developer

- User sudah login ke CLI: **Wrangler**, **Firebase**, dan **Clasp** dengan akun operator (email operator disimpan di secret manager, **bukan** di dokumentasi ini — gunakan placeholder `master@example.com` di dokumentasi dan env example).
- Email tersebut diasumsikan sebagai master account pertama (lihat `.env.example` → `MASTER_ACCOUNT_EMAILS`).
- OS: macOS (darwin), shell: zsh.
- Aplikasi ditargetkan PWA siap install di Google Chrome sejak MVP.

## Lampiran B — Aturan Ketat yang Tidak Boleh Dilanggar

1. **Bahasa Indonesia** untuk seluruh teks user-facing.
2. **D1 adalah source of truth**, tidak boleh diganti.
3. **Firebase RTDB hanya signaling**, tidak boleh jadi database utama.
4. **Permission selalu dicek di Worker**, tidak pernah hanya frontend.
5. **Setiap mutation menulis activity_logs** dalam transaksi yang sama.
6. **UUID dibuat di frontend** untuk semua `INSERT`, agar optimistic UI konsisten.
7. **Secret tidak pernah ter-commit**; hanya `.env.example` yang tercommit.
8. **Tidak ada fitur yang dibangun sekaligus**; tahapan harus berurutan dan masing-masing selesai sebelum lanjut.

---

**Akhir Tahap 1. Siap lanjut ke Tahap 2 (Kiro Steering Files) setelah blueprint ini disetujui.**
