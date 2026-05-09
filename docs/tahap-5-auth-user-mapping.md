# Spec Tahap 5 — Firebase Auth Verification & User Mapping

> Dokumen ini merekam apa yang dibangun di Tahap 5: fondasi backend auth New Trello di Cloudflare Worker. Tidak ada UI di tahap ini; frontend akan memakai endpoint ini mulai Tahap 9.

---

## 1. Ringkasan Tahap 5

Tahap 5 menambahkan:

- **Cloudflare Worker** `apps/worker/` dengan Hono.js routing.
- **Firebase ID token verifier** via `jose` + public x509 certs Google (tanpa Firebase Admin SDK).
- **Auth middleware** yang melampirkan user terverifikasi ke context Hono.
- **Session service** yang mengecek eligibility, upsert `users`, klaim undangan, dan mengembalikan payload dashboard.
- **Invitation claim service** untuk workspace & board invitation (idempotent, login-by-email).
- **Visibility service** yang menghitung workspace + board yang bisa dilihat user.
- **Endpoint**: `GET /health`, `POST /auth/session`, `GET /me`.
- **Seed script** `scripts/seed-master-accounts.mjs`.
- **Error envelope** konsisten dalam Bahasa Indonesia.

Belum dibangun: permission engine lengkap (Tahap 6), workspace/board CRUD (Tahap 7–8), Kanban UI (Tahap 11), realtime publisher (Tahap 12), media runtime (Tahap 14), cron runtime (Tahap 15).

## 2. Arsitektur Auth

```
Browser (SvelteKit, Tahap 9+)
   │  Firebase Auth (Google)
   │    ↓ getIdToken()
   │
   ▼ Authorization: Bearer <id_token>
Cloudflare Worker
   ├─ corsMiddleware (whitelist origin)
   ├─ requireFirebaseAuth middleware
   │     ├─ extract Bearer token
   │     ├─ verifyFirebaseIdToken (issuer/audience/sig/email_verified/provider)
   │     └─ stash VerifiedFirebaseUser di context
   ├─ session-service
   │     ├─ cek eligibility (master/ws member/bd member/invite pending)
   │     ├─ upsert users
   │     ├─ claim invitations (workspace + board, idempotent)
   │     └─ hitung visible workspaces/boards + pending count
   └─ JSON response envelope Bahasa Indonesia
         │
         ▼
D1 (source of truth): users, master_accounts, workspace_members, board_members,
                       *_invitations, activity_logs, realtime_outbox
```

## 3. Firebase ID Token Verification

Implementasi: `apps/worker/src/auth/firebase-token.ts`.

- Fetch public x509 certificates Google dari:
  `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`
- Cache in-memory per isolate dengan `Cache-Control: max-age` Google (fallback 1 jam, minimum 60 detik).
- Extract `kid` dari JWT header, cari cert PEM, `importX509(pem, 'RS256')`.
- `jose.jwtVerify` memvalidasi:
  - `issuer === "https://securetoken.google.com/<FIREBASE_PROJECT_ID>"`
  - `audience === FIREBASE_PROJECT_ID`
  - `alg === 'RS256'`
  - signature valid
  - `exp > now`
- Additional checks:
  - `sub` harus ada.
  - `email` harus ada.
  - `email_verified !== false` (kalau absent, dianggap true demi kompatibilitas dengan claim Google yang terkadang tidak meng-include field).
  - `firebase.sign_in_provider`, jika ada, harus `'google.com'`.
- Email dinormalisasi ke lowercase sebelum dikembalikan.

## 4. Mengapa Worker Harus Verifikasi Token

- **Zero-trust**: frontend bisa di-bypass via dev tools; ID token adalah satu-satunya sinyal identitas yang bisa dipercaya.
- **Tanpa stateful session**: Worker tidak simpan session, verifikasi per request. Ini sesuai prinsip edge-first di `.kiro/steering/architecture.md`.
- **Independen dari Firebase Admin SDK**: Worker runtime tidak mendukung library Admin penuh; JWKS/x509 approach lebih ringan dan cukup untuk verifikasi token.

## 5. Flow `POST /auth/session`

```
1. Authorization header harus Bearer <id_token>.
2. CORS check + verify token.
3. Optional body: { "claim_invitations": boolean } (default true).
4. Load eligibility pre-user:
     - email ∈ master_accounts (status='active', revoked_at IS NULL)
     - user aktif di workspace_members
     - user aktif di board_members
     - pending workspace_invitations (expires_at > now)
     - pending board_invitations (expires_at > now)
5. Jika tidak ada satu pun → 403 NOT_INVITED dengan pesan
   "Akun Anda belum diundang ke aplikasi ini."
6. Upsert users:
     - Cari by firebase_uid, fallback by email.
     - Jika existing.status != 'active' → 403 akun dinonaktifkan.
     - Jika existing.firebase_uid berbeda dari token → 409 conflict.
     - Jika tidak ada row → INSERT + activity_log 'user.created'.
     - Else → UPDATE profile + last_login_at.
7. Claim invitations (jika enabled):
     - expireOldInvitationsForEmail (status='expired' untuk yang lewat).
     - claimWorkspaceInvitations: insert workspace_members idempotent,
       mark invitation 'accepted', activity_log + realtime_outbox.
     - claimBoardInvitations: ensure workspace_members (limited_guest jika baru),
       insert board_members idempotent, mark invitation 'accepted',
       activity_log + realtime_outbox.
8. Hitung post-claim:
     - getVisibleWorkspaces
     - getVisibleBoards
     - countPendingInvitations
9. Respond JSON dengan shape SessionPayload.
```

## 6. Flow `GET /me`

- Verifikasi token + eligibility, **tidak** upsert, **tidak** claim invitations.
- Jika `users` row belum ada → 404 `SESSION_NOT_INITIALIZED` dengan pesan:
  *"Sesi belum dibuat. Silakan masuk ulang."*
  Frontend harus memanggil `POST /auth/session` terlebih dahulu.
- Jika user tidak eligible lagi (misal master di-revoke, membership di-remove, undangan expired) → 403 `NOT_INVITED`.
- Jika ok → kembalikan `SessionPayload` snapshot (claimed_invitations = 0).

## 7. Master Account Check

- `master_account` hanya memberikan hak **membuat workspace**, tidak akses global.
- `is_master_account = true` hanya jika ada baris di `master_accounts` dengan:
  - `email = <normalized email>`
  - `status = 'active'`
  - `revoked_at IS NULL`
- `can_create_workspace === is_master_account` di Tahap 5. Workspace creation API dibuat di Tahap 7 dan tetap re-check status master server-side.
- Jika master direvoke, workspace yang sudah dibuat tetap aktif; user hanya kehilangan kemampuan membuat workspace baru.

## 8. User Mapping

Tabel target: `users`.

- `firebase_uid` unik, `email` unik.
- Strategi resolve:
  1. Cari by `firebase_uid` → kalau match, update.
  2. Cari by `email` → kalau ada dan `firebase_uid IS NULL`, link (isi `firebase_uid`).
  3. Cari by `email` → kalau ada tapi `firebase_uid` berbeda, return **409 CONFLICT** (safety).
  4. Kalau tidak ada sama sekali, INSERT baru.
- Status user hanya `'active'` boleh login; `'suspended'` / `'deleted'` → 403.

## 9. Invitation Claiming

File: `apps/worker/src/auth/invitation-claim-service.ts`.

Login-based (tidak butuh raw token; email sudah terverifikasi Firebase):

- `expireOldInvitationsForEmail` jalan dulu di awal.
- `claimWorkspaceInvitations`: iterate pending workspace_invitations yang match email + `expires_at > now`. Untuk tiap invite:
  - Insert `workspace_members` jika belum ada (active). Idempoten berkat partial unique index.
  - Mark invitation `accepted` dengan `WHERE status='pending'` (concurrent-safe).
  - Tulis `activity_logs` + `realtime_outbox` (entity_type `workspace_member`, action `created`).
- `claimBoardInvitations`: mirip, tapi jika user belum `workspace_members`, auto-insert dengan role `limited_guest` + `assigned_boards_only`. Lalu insert `board_members`.
- Expired invitation tidak bisa di-claim; pesan error tidak dikirim ke user karena login-time claim melewati yang expired tanpa side-effect.

## 10. Visible Workspaces & Boards

File: `apps/worker/src/auth/visibility-service.ts`.

- **Visible workspaces**: union (workspace_members aktif user) + (workspace dari board_members aktif user via join). Saat ini query hanya ambil dari `workspace_members` (cukup karena `claimBoardInvitations` sudah membuat `limited_guest` row). Union via join tetap dipersiapkan untuk Tahap 6.
- **Visible boards**:
  - Jika user punya `board_members` aktif untuk board X → include.
  - Jika user punya `workspace_members` dengan `access_scope='full_workspace'` dan board visibility bukan `private`/`assigned_only` → include.
  - Exclude `boards.deleted_at IS NOT NULL`.
- Field yang dikembalikan compact: id, workspace_id, name, slug, visibility, board_role (nullable), workspace_access_scope (nullable).

## 11. Activity Logs

Event yang dicatat di Tahap 5:

| Action | Category | Visibility scope | Trigger |
| --- | --- | --- | --- |
| `user.created` | `system` | `system_only` | First-time login. |
| `workspace.member.added` | `invitations` | `workspace_members` | Claim workspace invitation atau auto-create limited_guest dari board invitation. |
| `invitation.accepted` | `invitations` | `workspace_members` / `board_members` | Claim sukses. |
| `board.member.added` | `invitations` | `board_members` | Claim board invitation. |

Log rejected login (NOT_INVITED) **tidak** dibuat di Tahap 5 untuk hindari spam. Rate-limited security log dapat ditambah di Tahap 16.

## 12. Realtime Outbox

Event yang dikirim ke `realtime_outbox` (belum dipublish ke RTDB sampai Tahap 12):

- `workspace_member` / `created` — saat user masuk workspace (invite atau auto-create).
- `board_member` / `created` — saat user masuk board.

Envelope mengikuti `schema_version: 1` dari `.kiro/steering/realtime-envelope.md`. Mutation_id null karena claim ini tidak datang dari mutation frontend.

## 13. Error Responses Bahasa Indonesia

| Status | Code | Message |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | Sesi login tidak valid. |
| 401 | `INVALID_TOKEN` | Token login tidak valid. |
| 401 | `TOKEN_EXPIRED` | Token login sudah kedaluwarsa. |
| 403 | `EMAIL_NOT_VERIFIED` | Email Google Anda belum terverifikasi. |
| 403 | `PROVIDER_NOT_ALLOWED` | Hanya akun Google yang diizinkan untuk masuk. |
| 403 | `NOT_INVITED` | Akun Anda belum diundang ke aplikasi ini. |
| 403 | `FORBIDDEN` | Akses ditolak. (pesan dapat lebih spesifik) |
| 404 | `SESSION_NOT_INITIALIZED` | Sesi belum dibuat. Silakan masuk ulang. |
| 400 | `VALIDATION_ERROR` | Pesan validasi spesifik. |
| 409 | `CONFLICT` | Akun sudah terhubung ke perangkat Google lain. Hubungi administrator. |
| 500 | `DATABASE_ERROR` | Terjadi kesalahan pada database. |
| 500 | `INTERNAL_ERROR` | Terjadi kesalahan internal. |
| 404 | `NOT_FOUND` | Endpoint tidak ditemukan. |

Semua response punya shape `{ ok: false, error: { code, message, details? } }`.

## 14. Env Variables

Wrangler-side (non-secret, di `wrangler.toml` [vars]):

- `APP_ENV` — `development` / `staging` / `production`.
- `FIREBASE_PROJECT_ID` — bukan secret; muncul di config Firebase client.
- `ALLOWED_ORIGINS` — whitelist CORS, comma-separated.

Wrangler-side (secret, via `wrangler secret put`):

- `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL` (reserved, belum dipakai di Tahap 5 karena verifikasi pakai JWKS/x509 public).
- `IMGBB_API_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT` (Tahap 14).
- `GAS_BACKUP_WEBAPP_URL`, `GAS_BACKUP_SHARED_SECRET` (Tahap 15).
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_DEFAULT_CHAT_ID` (Tahap 14/15).
- `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` (Tahap 14).

Root `.env.example` tetap sumber placeholder; secret asli **tidak** di repo.

## 15. Cara Seed Master Account

```
# Print SQL (aman, default):
MASTER_ACCOUNT_EMAILS="master@example.com,ops@example.com" \
  node scripts/seed-master-accounts.mjs --print-sql

# Eksekusi ke D1 lokal:
MASTER_ACCOUNT_EMAILS="master@example.com" \
  node scripts/seed-master-accounts.mjs --execute --local --db=new-trello

# Eksekusi ke D1 remote:
MASTER_ACCOUNT_EMAILS="master@example.com" \
  node scripts/seed-master-accounts.mjs --execute --remote --db=new-trello
```

- Script memakai `INSERT OR IGNORE` agar idempotent.
- Email asli tidak boleh masuk ke repo; hanya lewat env lokal/CI secret.
- Via npm: `npm run seed:master -- --print-sql` (lihat root `package.json`).

## 16. Menjalankan Worker Lokal

Prasyarat:
- Sudah `wrangler login`.
- Buat D1 database: `wrangler d1 create new-trello` dan salin `database_id` ke `wrangler.toml`.
- Apply migrations: `npm run migrate:local`.
- Set variable lokal:
  - Edit `apps/worker/.dev.vars` (file **digitignore**) dengan:
    ```
    FIREBASE_PROJECT_ID=your-firebase-project-id
    ALLOWED_ORIGINS=http://localhost:5173
    ```

Perintah:

```
# Dari root:
npm run dev:worker

# Build dry-run (validasi bundle):
npm run build:worker

# Typecheck:
npm run typecheck:worker

# Deploy:
npm run deploy:worker
```

## 17. Test Manual dengan Token Firebase

1. Buat Firebase project, enable Google Sign-In.
2. Dari frontend dev atau tool seperti `firebase-auth-rest`, login dan ambil `idToken`.
3. Panggil health: `curl http://127.0.0.1:8787/health`.
4. Panggil session (pertama kali):
   ```
   curl -X POST http://127.0.0.1:8787/auth/session \
     -H "Authorization: Bearer <ID_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{}'
   ```
   - Jika email belum di `master_accounts` atau belum diundang → `403 NOT_INVITED`.
   - Jika master terdaftar → session payload lengkap.
5. Setelah user row ada, `GET /me` bisa dipakai untuk snapshot berikutnya.

## 18. Batasan Tahap 5

- **Tidak** membuat workspace/board/list/card — itu Tahap 7–11.
- **Tidak** mempublish event ke Firebase RTDB — itu Tahap 12.
- **Tidak** mengirim Telegram notifikasi atau upload media — Tahap 14–15.
- **Tidak** memiliki UI — Tahap 9+.
- Permission check masih sederhana (hanya eligibility); full matrix di Tahap 6.
- Token raw invitation belum didukung; claim saat ini **login-based only** (email match).
- `idempotency-service` hanya skeleton; mutation endpoint lengkap pakai ini di Tahap 7+.
- Belum ada rate limiting per endpoint (Tahap 16).
- CORS pakai whitelist sederhana; tambahan security headers (CSP) di Tahap 9/16.

## 19. Kesiapan Tahap 6

Tahap 6 adalah **Permission Engine**. Fondasi Tahap 5 sudah menyediakan:

- `users`, `workspace_members`, `board_members`, `workspace_permission_overrides`, `board_permission_overrides` semua siap di D1.
- `@new-trello/shared` punya permission keys lengkap + type helper.
- Auth middleware siap menyuplai `firebaseUser` untuk mapping ke `users.id`.
- Activity log & realtime outbox service siap diperluas saat permission engine mulai menghasilkan event.

Tahap 6 akan menambah: `apps/worker/src/services/permission-service.ts` dengan `hasPermission()`, middleware `requirePermission(key)`, board/workspace context loader, dan unit test matrix role × permission.
