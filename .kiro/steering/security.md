---
inclusion: always
---

# Steering: Keamanan New Trello

## Prinsip

1. **Zero-trust terhadap frontend.** Frontend auth state, permission state, dan user role adalah saran UX, bukan gerbang keamanan.
2. **Verifikasi Firebase ID token di setiap request protected.**
3. **Secret hanya di Worker.** Tidak pernah di bundle frontend.
4. **Prepared statements selalu.** Tidak ada interpolasi SQL.
5. **Validasi input server-side.** Jangan pernah trust body request.
6. **Destructive action** wajib lewat permission check + activity log.

## Firebase ID Token Verification

Setiap endpoint protected di Worker **wajib**:

```
1. Ambil header Authorization: Bearer <ID token>.
2. Jika tidak ada → 401 "Sesi Anda telah berakhir. Silakan masuk kembali."
3. Verifikasi token:
   - Ambil JWKS Google: https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com
     atau https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com
     (cache JWKS dengan ETag / max-age).
   - Validasi signature (RS256).
   - Validasi claims:
     - iss == "https://securetoken.google.com/{FIREBASE_PROJECT_ID}"
     - aud == FIREBASE_PROJECT_ID
     - auth_time <= now
     - exp > now
     - sub != ""
4. Ekstrak uid, email, email_verified, name, picture.
5. Jika email_verified == false → tolak dengan pesan Bahasa Indonesia.
6. Load user dari tabel users by uid. Jika tidak ada → return 403 (kecuali endpoint /auth/session yang bootstrap mapping).
```

Aturan tambahan:
- **Jangan percaya custom claims** yang tidak di-set oleh Worker sendiri.
- **Jangan simpan ID token di server.** Stateless, verifikasi per request.
- **Jangan pakai Firebase Admin SDK berat** di Worker kecuali benar-benar perlu. JWKS verify manual cukup untuk verifikasi token dan lebih ringan.

## Secrets Management

### Yang boleh di frontend (PUBLIC_*)
- `PUBLIC_FIREBASE_API_KEY` — ini bukan secret real; ini hanya identifier Firebase project.
- `PUBLIC_FIREBASE_AUTH_DOMAIN`
- `PUBLIC_FIREBASE_PROJECT_ID`
- `PUBLIC_FIREBASE_DATABASE_URL`
- `PUBLIC_APP_NAME`, `PUBLIC_API_BASE_URL`

### Yang TIDAK boleh di frontend
- `FIREBASE_PRIVATE_KEY` (service account)
- `FIREBASE_CLIENT_EMAIL`
- `IMGBB_API_KEY`
- `IMAGEKIT_PRIVATE_KEY`
- `GOOGLE_PRIVATE_KEY` (service account untuk Sheets)
- `D1_DATABASE_ID` (opsional; tidak sensitif tapi tidak perlu ada di frontend)

### Penyimpanan Secret
- **Worker**: gunakan `wrangler secret put <NAME>` (bukan `vars` di `wrangler.toml`).
- **Frontend**: hanya `PUBLIC_*` di `.env` saat build (Vite inject).
- **Service account JSON**: jangan pernah di-commit. Gunakan pattern di `.gitignore`: `*-firebase-adminsdk-*.json`, `service-account*.json`.

### `.env.example`
- Hanya placeholder.
- Tidak boleh ada email asli, API key asli, atau URL internal organisasi.
- `MASTER_ACCOUNT_EMAILS` di `.env.example` **wajib** placeholder seperti `master@example.com`.

## Validasi Input

Semua body request dan query param yang masuk ke Worker **wajib** divalidasi.

- Gunakan **zod** di `packages/shared/src/validators/` supaya frontend dan Worker pakai schema yang sama.
- Validasi mencakup:
  - Tipe data (string, number, boolean, uuid, email, dll).
  - Format UUID untuk `id`, `mutation_id`, `entity_id`.
  - Length limits (title max 200 karakter, description max 10_000 karakter, dsb).
  - Enum values (role, action, access_scope).
  - Pattern (email valid).
- Jika validasi gagal → 400 Bad Request dengan pesan Bahasa Indonesia:
  - *"Data yang dimasukkan tidak valid: {detail}."*

Jangan percaya bahwa frontend sudah validasi. Worker selalu validasi ulang.

## CORS

- Whitelist origin spesifik, jangan `Access-Control-Allow-Origin: *`.
- Origin yang diallow:
  - `https://{FRONTEND_PROD_DOMAIN}`
  - `https://{STAGING_DOMAIN}` (jika ada)
  - `http://localhost:5173` (dev)
- Allow headers: `Authorization`, `Content-Type`, `X-Requested-With`.
- Allow methods: `GET`, `POST`, `PATCH`, `DELETE`, `OPTIONS`.
- Credentials: `true` jika pakai cookie session (seharusnya tidak, karena pakai Bearer token).

## Rate Limiting

Strategi awal:

| Endpoint | Limit |
| --- | --- |
| `POST /auth/session` | 20/menit per IP |
| `POST /workspaces` | 10/menit per user |
| `POST /*/invitations` | 20/menit per user |
| `POST /cards/*/attachments` (upload) | 30/menit per user |
| Mutation lain | 300/menit per user |
| Read (GET) | 1000/menit per user |

Implementasi:
- **Cloudflare Rate Limiting Rules** di dashboard Cloudflare untuk hard rules.
- **Sliding window KV** atau **Durable Object counter** untuk rate limit per user.
- Response 429 dengan pesan: *"Terlalu banyak permintaan. Mohon tunggu sebentar."* + header `Retry-After`.

## Upload Sanitization

Lihat `media-upload.md` untuk detail lengkap. Highlights:

- MIME type whitelist di-enforce.
- Ekstensi berbahaya diblock.
- Filename di-sanitize.
- Magic bytes check untuk image.
- Size limit 10 MB default.
- API key provider tidak di frontend.

## Destructive Action

Yang dianggap destructive:
- Delete workspace/board/list/card/comment/attachment (soft atau hard).
- Remove member.
- Revoke invitation.
- Role change yang menurunkan permission.
- Override deny permission.

Semua destructive action:
1. **Permission check** sebelum eksekusi.
2. **Activity log** dalam transaksi yang sama.
3. **Realtime event** dikirim untuk notifikasi.
4. **Untuk delete workspace/board**: tambahan konfirmasi UI ("ketik nama untuk konfirmasi") + hanya role owner/admin.
5. **Tidak ada hard delete langsung dari endpoint user.** Semua user delete adalah soft delete; hard delete hanya dari cron purge.

## SQL Injection Prevention

- **Prepared statements selalu.** Lihat `database-conventions.md`.
- **Dynamic table/column name**: jika benar-benar perlu, whitelist nama di server (misal `['cards', 'lists']`), jangan bind dari user input.
- **Tidak ada eval, tidak ada Function constructor**, tidak ada dynamic import berdasarkan user input.

## CSP (Content Security Policy)

Frontend (SvelteKit) set CSP header untuk production:

```
default-src 'self';
script-src 'self' 'wasm-unsafe-eval' https://apis.google.com;
style-src 'self' 'unsafe-inline';
img-src 'self' data: https://lh3.googleusercontent.com https://i.ibb.co https://ik.imagekit.io;
connect-src 'self' https://{WORKER_DOMAIN} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://{FIREBASE_PROJECT}.firebaseio.com wss://{FIREBASE_PROJECT}.firebaseio.com;
font-src 'self' data:;
frame-ancestors 'none';
base-uri 'self';
form-action 'self';
```

`style-src 'unsafe-inline'` kadang perlu untuk Svelte component injected style; kalau bisa lebih ketat (nonce/hash), lakukan.

## Cookie & Token Storage

- ID token disimpan oleh Firebase SDK di memory + IndexedDB (default behaviour).
- **Jangan** simpan ID token di localStorage manual (Firebase SDK sudah urus).
- **Jangan** pakai cookie untuk session (tidak kompatibel dengan stateless Worker).
- Refresh token otomatis oleh Firebase SDK.
- Logout: call `firebaseAuth.signOut()` + clear Svelte stores.

## Permission Re-check After Role Change

Ketika role user berubah:
- Semua ID token user yang aktif tetap valid sampai expire (1 jam default).
- Worker tetap cek permission DB setiap request (bukan dari token), jadi role change berefek instan.
- Cache user context di Worker maksimal 60 detik untuk menghindari stale.

## Tambahan: `.env.example` Hygiene

Jika `.env.example` sebelumnya sempat berisi email asli untuk `MASTER_ACCOUNT_EMAILS`, wajib diganti dengan placeholder:

```
MASTER_ACCOUNT_EMAILS="master@example.com"
```

Nilai asli hanya boleh ada di `.env` lokal (yang di-gitignore) atau di Worker Secret (production). Ini sudah dilakukan di Tahap 2.

## Checklist Security Review (untuk Tahap 16)

- [ ] Verifikasi ID token di semua endpoint protected.
- [ ] JWKS cache dengan ETag / max-age.
- [ ] CORS whitelist spesifik.
- [ ] Rate limiting aktif.
- [ ] Prepared statements di semua query.
- [ ] Input validation di semua endpoint (zod schema).
- [ ] Permission check di semua mutation.
- [ ] Activity log di semua mutation.
- [ ] Upload sanitization.
- [ ] CSP header production.
- [ ] No secret di frontend bundle (grep check).
- [ ] RTDB security rules block client write.
- [ ] Service account JSON tidak ter-commit.
- [ ] `.env.example` tanpa data asli.
- [ ] Logs tidak mengandung secret.
- [ ] `console.log` production dibersihkan.
