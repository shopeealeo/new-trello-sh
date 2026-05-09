# Tahap 9 — Frontend Auth dan Protected Layout

> Laporan teknis penyelesaian Tahap 9 dari roadmap `tahap-tahap.md`. Scope: scaffold SvelteKit + Tailwind, integrasi Firebase Auth client, API client untuk Worker, Svelte stores auth/session/workspace, komponen layout, dan tiga grup halaman: publik (`/login`, `/not-invited`, `/accept-invitation`), protected (`/app`, `/app/workspaces/...`), serta manifest PWA dasar.

## 1. Tujuan

Menyiapkan fondasi UI yang wajib sebelum halaman pengelolaan workspace/board (Tahap 10) dan Kanban (Tahap 11). Yang harus berjalan di akhir Tahap 9:

1. Pengguna dapat masuk dengan akun Google via Firebase Auth.
2. Worker dipanggil dengan Bearer ID token. 401 otomatis menendang ke `/login`, 403 `NOT_INVITED` menendang ke `/not-invited`.
3. Layout `/app` melakukan bootstrap sesi (`POST /auth/session`) dengan auto-claim undangan.
4. Komponen sidebar memperlihatkan ruang kerja + papan yang visible sesuai permission backend.
5. Halaman papan individu menampilkan metadata dan placeholder Kanban (ditulis pada Tahap 11).

Tahap ini **tidak** membangun: modal undangan, mutation workspace/board/list/card, drag-and-drop, realtime, upload lampiran. Semua itu punya tahap sendiri.

## 2. Struktur Folder yang Ditambahkan

```
apps/web/
├── static/
│   ├── favicon.svg
│   └── manifest.webmanifest          ← PWA manifest (Tahap 9)
├── src/
│   ├── app.html                      ← lang="id", theme-color, manifest link
│   ├── app.css                       ← Tailwind base + focus ring global
│   ├── app.d.ts
│   ├── lib/
│   │   ├── config/
│   │   │   └── env.ts                ← reader PUBLIC_* + validasi kehadiran
│   │   ├── firebase/
│   │   │   ├── client.ts             ← initializeApp singleton (browser-only)
│   │   │   └── auth.ts               ← sign-in Google, refresh token, logout
│   │   ├── api/
│   │   │   ├── client.ts             ← fetch wrapper + Bearer token + redirect
│   │   │   ├── errors.ts             ← ApiClientError + flag isSessionInvalid
│   │   │   ├── types.ts              ← ApiEnvelope / ApiCallOptions
│   │   │   ├── auth-api.ts           ← POST /auth/session, GET /me
│   │   │   ├── workspace-api.ts      ← GET /workspaces, GET /workspaces/:id
│   │   │   ├── board-api.ts          ← GET /workspaces/:id/boards, GET /boards/:id
│   │   │   ├── permission-api.ts     ← GET /permissions/effective
│   │   │   └── index.ts              ← barrel export
│   │   ├── stores/
│   │   │   ├── auth-store.ts         ← Firebase profile + ready flag
│   │   │   ├── session-store.ts      ← sesi backend + bootstrap/clear/signOut
│   │   │   ├── workspace-store.ts    ← seleksi workspace + cache board detail
│   │   │   └── index.ts
│   │   ├── i18n/
│   │   │   ├── common.ts
│   │   │   ├── errors.ts             ← translate ApiErrorCode → Bahasa Indonesia
│   │   │   ├── auth.ts               ← judul/subjudul /login, /not-invited, dll
│   │   │   ├── workspace.ts          ← label role + access scope Bahasa Indonesia
│   │   │   └── index.ts
│   │   └── components/
│   │       ├── common/
│   │       │   ├── Badge.svelte
│   │       │   ├── Button.svelte
│   │       │   ├── Card.svelte
│   │       │   ├── EmptyState.svelte
│   │       │   ├── ErrorState.svelte
│   │       │   └── LoadingState.svelte
│   │       ├── auth/
│   │       │   ├── AuthLoading.svelte
│   │       │   ├── GoogleLoginButton.svelte
│   │       │   └── NotInvitedCard.svelte
│   │       └── layout/
│   │           ├── AppShell.svelte
│   │           ├── BoardList.svelte
│   │           ├── Sidebar.svelte
│   │           ├── Topbar.svelte
│   │           ├── UserMenu.svelte
│   │           └── WorkspaceSwitcher.svelte
│   └── routes/
│       ├── +layout.ts                ← ssr=false, csr=true (aplikasi SPA)
│       ├── +layout.svelte            ← import app.css + <svelte:head>
│       ├── +page.svelte              ← redirect root → /login atau /app
│       ├── login/+page.svelte
│       ├── not-invited/+page.svelte
│       ├── accept-invitation/+page.svelte   ← placeholder Bahasa Indonesia
│       └── app/
│           ├── +layout.ts
│           ├── +layout.svelte                ← bootstrap sesi + redirect guard
│           ├── +page.svelte                  ← dasbor workspace
│           └── workspaces/[workspaceId]/
│               ├── +page.svelte              ← daftar papan per ruang kerja
│               └── boards/[boardId]/+page.svelte  ← placeholder Kanban
```

## 3. Alur Autentikasi di Frontend

### 3.1 Halaman root `/`

1. Subscribe `authStore`.
2. `state.ready === true && firebaseUser` → `goto('/app')`.
3. `state.ready === true && !firebaseUser` → `goto('/login')`.
4. Selama `!ready`, render `AuthLoading`.

### 3.2 `/login`

1. `GoogleLoginButton` memanggil `signInWithGoogle()`.
2. Coba popup; kalau `popup-blocked` atau `operation-not-supported-in-this-environment` → fallback `signInWithRedirect`.
3. Sukses → observer `authStore` memicu `goto('/app')`.
4. Error → terjemahkan via `translateFirebaseAuthCode` lalu tampilkan banner error.
5. Bila halaman dibuka dengan `?reason=session_expired` (akibat 401 dari API client), tampilkan pesan "Sesi Anda sudah berakhir. Silakan masuk kembali."

### 3.3 `/app` layout (protected)

1. Tunggu `authStore.ready`.
2. Bila tidak ada `firebaseUser`, `goto('/login', { replaceState: true })`.
3. Bila `sessionStore.status === 'idle'`, panggil `sessionStore.bootstrap()` yang:
   - `POST /auth/session` dengan `claim_invitations = true`.
   - Ambil `SessionPayload` (user, is_master_account, visible_workspaces, visible_boards, pending_invitations, claimed_invitations).
   - Hydrate `workspaceStore`.
4. Bila `POST /auth/session` mengembalikan `NOT_INVITED`, redirect `/not-invited`.
5. Bila error lain, tampilkan `ErrorState` dengan tombol **Coba Lagi** yang memanggil `sessionStore.bootstrap()` lagi.
6. Setelah ready, render children (dasbor atau halaman workspace/board).

### 3.4 `/not-invited`

1. Menampilkan `NotInvitedCard` dengan email yang login sekarang.
2. Tombol **Keluar dan coba akun lain** memanggil `logoutFirebase` + `sessionStore.clear()` + `goto('/login')`.

### 3.5 `/accept-invitation`

Placeholder Bahasa Indonesia. Mekanisme token-based link belum dibangun (per Tahap 5–8 cukup login-based claim). Tombol mengarahkan ke `/login`.

## 4. API Client

`apps/web/src/lib/api/client.ts` membungkus `fetch`:

- Base URL dari `PUBLIC_API_BASE_URL` (default `http://localhost:8787`).
- Setiap request authenticated mengambil ID token via `getFreshIdToken()` (tanpa force refresh). Kalau null → langsung lempar `ApiClientError` status 401 + redirect `/login`.
- Parse envelope Worker `{ok, data}` / `{ok:false, error}` menjadi `T` atau `ApiClientError`.
- Mapping side-effect:
  - `isSessionInvalid` (401, `UNAUTHORIZED|INVALID_TOKEN|TOKEN_EXPIRED|SESSION_NOT_INITIALIZED`) → `goto('/login?reason=session_expired')`.
  - `isNotInvited` (`NOT_INVITED`) → `goto('/not-invited')`.
- `apiDelete` bisa menerima JSON body untuk `mutation_id` (diperlukan Tahap 10+).
- Helper `createMutationId()` mengembalikan UUID v4 (pakai `crypto.randomUUID` bila tersedia) — disediakan sekarang supaya store mutation (Tahap 10) bisa langsung pakai.

## 5. Svelte Stores

### 5.1 `authStore`

State: `{ ready, firebaseUser, signingIn, error }`. `subscribe` yang pertama memicu `handleRedirectResultIfNeeded` + `onAuthStateChanged` sekali untuk lifetime app. Store juga menyediakan `reset()` (untuk logout) dan `teardown()` (untuk hot reload dev).

### 5.2 `sessionStore`

State `{ status, session, error, hydrated }` dengan `status ∈ {'idle','loading','ready','error'}`. Metode publik:

- `bootstrap()` — memanggil `createSession(true)` dan menangani ApiClientError → mengisi `error` Bahasa Indonesia.
- `clear()` — reset ke `{ status: 'idle', hydrated: true }`.
- `signOut()` — `logoutFirebase()` + reset auth store + clear sesi.
- `snapshot()` — memberi state saat ini tanpa subscribe (dipakai di `/app` layout untuk menentukan apakah perlu bootstrap).

### 5.3 `workspaceStore`

Menampung workspace + board yang di-hydrate dari sesi. Menyediakan:
- `hydrateFromSession({workspaces, boards})` dipanggil setelah sesi ready.
- `selectWorkspace(id)` dipakai oleh sidebar / sinkron dengan URL.
- `ensureBoardsLoaded(workspaceId)` — memanggil `GET /workspaces/:id/boards` dan memoize ke `detailedBoards`. Sumber kebenaran sidebar tetap `visible_boards` dari sesi, tetapi halaman `/app/workspaces/[id]` siap untuk data board yang lebih kaya (member_count, list_count) saat Tahap 10 merender "Pengaturan Papan".

Store turunan (`derived`) menyajikan workspace yang sedang dipilih + board yang lolos filter.

## 6. UI Bahasa Indonesia

Semua teks user-facing dikumpulkan di `apps/web/src/lib/i18n/*.ts`:

- Tombol dan label generik (`common.ts`).
- Pesan error (`errors.ts`).
- Halaman auth (`auth.ts`).
- Workspace / papan (`workspace.ts`) — termasuk peta `role → 'Pemilik'`, `access_scope → 'Seluruh Ruang Kerja'`.

Glosarium mengikuti `.kiro/steering/i18n-id.md`. Tidak ada library i18n (svelte-i18n, @inlang) — konstanta cukup sampai Tahap 16.

## 7. PWA Manifest Dasar

`apps/web/static/manifest.webmanifest`:

```json
{
  "name": "New Trello",
  "short_name": "New Trello",
  "lang": "id",
  "start_url": "/app",
  "scope": "/",
  "display": "standalone",
  "background_color": "#f8fafc",
  "theme_color": "#4f46e5"
}
```

`app.html` menautkan `<link rel="manifest">` dan `<meta name="theme-color">`. Service Worker lengkap (stale-while-revalidate, network-first, cache-first) baru dibangun pada tahap yang lebih matang (Tahap 16 atau saat offline retry queue disiapkan).

## 8. Integrasi dengan Worker (Kontrak yang Dipakai Frontend)

| Frontend call | Endpoint Worker | Tahap | Dipakai di |
| --- | --- | --- | --- |
| `createSession()` | `POST /auth/session` | 5 | `/app` layout bootstrap |
| `getMe()` (disiapkan, belum dipakai) | `GET /me` | 5 | cadangan polling sesi |
| `listWorkspaces()` | `GET /workspaces` | 7 | cadangan untuk `/app` (data utama dari sesi) |
| `getWorkspace()` | `GET /workspaces/:id` | 7 | cadangan untuk halaman workspace |
| `listBoardsForWorkspace()` | `GET /workspaces/:id/boards` | 8 | `workspaceStore.ensureBoardsLoaded` |
| `getBoard()` (disiapkan) | `GET /boards/:id` | 8 | cadangan halaman board |
| `getEffectivePermissions()` (disiapkan) | `GET /permissions/effective` | 6 | cadangan untuk UI Tahap 10 |

Semua endpoint mengirim `Authorization: Bearer <ID token>`; envelope sukses `{ok:true, data:{...}}`.

## 9. Keputusan Desain

### 9.1 Client-only rendering

`+layout.ts` menyetel `ssr = false` dan `csr = true`. Alasan:
- Firebase Web SDK butuh `window`/IndexedDB; SSR membuatnya mati.
- Sesi backend hanya dikenal saat ID token tersedia di browser.
- Tidak ada data publik yang perlu di-pre-render (no SEO untuk aplikasi internal).

Bila suatu saat butuh halaman publik statis (landing page), pisahkan di route group baru.

### 9.2 Tidak memakai library i18n

Struktur constant lebih kecil, cepat, dan tidak menambah stack. Kompatibel dengan `anti-ai-drift.md` ("Svelte stores cukup").

### 9.3 Tidak memakai state management eksternal

Svelte 5 runes (`$state`, `$derived`, `$effect`) + store custom sudah cukup.

### 9.4 `/app` layout memegang sumber kebenaran sesi

Semua halaman anak (`/app`, `/app/workspaces/[id]`, `/app/workspaces/[id]/boards/[id]`) menunggu `sessionStore.status === 'ready'` sebelum render body. Ini mencegah "flash of empty data" dan memastikan daftar workspace/board selalu sinkron dengan backend.

### 9.5 Dependency minimal

Tahap 9 hanya menambah:
- `firebase@10.14.1` (dependency runtime).
- `@sveltejs/adapter-auto@3.3.1`, `@sveltejs/kit@2.8.1`, `@sveltejs/vite-plugin-svelte@4.0.1`, `svelte@5.28.2`, `svelte-check@4.0.8`, `tailwindcss@3.4.14`, `autoprefixer@10.4.20`, `postcss@8.4.49`, `typescript@5.7.2`, `vite@5.4.11`.

> Svelte di-bump dari 5.1.16 → 5.28.2 untuk memperbaiki bug `esrap` "Not implemented type annotation EmptyStatement" yang muncul saat destructure `$props()` dengan anotasi TypeScript — bug ada di Svelte 5.1.x awal dan sudah diperbaiki di 5.5+.

Tidak ada library drag-and-drop, komponen UI besar (shadcn, skeleton), atau library popup baru.

## 10. Environment Variables

`apps/web/.env.example` (disalin ke `apps/web/.env.local`, file lokal di-gitignore):

```
PUBLIC_FIREBASE_API_KEY="REPLACE_ME"
PUBLIC_FIREBASE_AUTH_DOMAIN="REPLACE_ME"
PUBLIC_FIREBASE_PROJECT_ID="REPLACE_ME"
PUBLIC_FIREBASE_DATABASE_URL="REPLACE_ME"

PUBLIC_API_BASE_URL="http://localhost:8787"
PUBLIC_APP_NAME="New Trello"
```

`env.ts` melemparkan error Bahasa Indonesia bila `PUBLIC_FIREBASE_*` hilang:

> "Konfigurasi env hilang: PUBLIC_FIREBASE_API_KEY. Salin apps/web/.env.example ke apps/web/.env.local dan isi nilainya."

Tidak ada secret di frontend. Service account Google / ImgBB / ImageKit tetap hanya di Worker Secret.

## 11. Cara Menjalankan Secara Lokal

1. Jalankan Worker (butuh D1 terbind):
   ```
   npm run dev:worker
   ```
2. Salin `apps/web/.env.example` ke `apps/web/.env.local`, isi Firebase config.
3. Jalankan frontend:
   ```
   npm run dev:web
   ```
   Default dibuka di `http://localhost:5173`.
4. Jalankan `npm run typecheck`, `npm run build:web`, `npm run test:worker` sebelum commit.

`ALLOWED_ORIGINS` di `wrangler.toml` sudah menyertakan `http://localhost:5173` untuk CORS.

## 12. Validasi yang Dijalankan Sebelum Selesai

- `npm run typecheck --workspace=apps/web` → 0 errors, 0 warnings.
- `npm run typecheck --workspace=apps/worker` → 0 errors.
- `npm run test:worker` → 168 tests pass.
- `npm run build --workspace=apps/web` → Vite SSR bundle + client bundle berhasil. Adapter peringatan "adapter-auto" dipertahankan karena keputusan adapter final (Cloudflare Pages vs Firebase Hosting) masih di Tahap 16.
- `npm run build:worker` → dry-run wrangler sukses, bundle ~302 KiB / gz ~54 KiB.
- Secret sweep: tidak ada email / API key real di repo.

## 13. Risiko & Catatan

1. **Adapter-auto belum diganti** ke `adapter-cloudflare`. Ini akan dilakukan pada Tahap 16 saat deploy target difinalkan (Cloudflare Pages vs Firebase Hosting).
2. **Service Worker offline queue** belum ada. Tahap 9 hanya menyertakan `manifest.webmanifest`. Offline retry + cache strategi disusun saat Tahap 12 / 16.
3. **Halaman `/accept-invitation`** masih placeholder; link-based claim token akan ditambah saat kebutuhan mendesak muncul (tidak wajib MVP).
4. **`getEffectivePermissions`** sudah disediakan API client, tapi UI Tahap 9 belum mengkonsumsi — akan dipakai pada Tahap 10 untuk menampilkan/menyembunyikan tombol "Buat Papan", "Undang Anggota", dll.
5. **Wrangler 3.99 deprecation warning** tetap ada; upgrade ke v4 ditunda ke Tahap 16 sesuai keputusan sebelumnya.

## 14. Hand-off ke Tahap 10

Tahap 10 (Workspace/Board/Member/Invite UI) akan membangun di atas fondasi ini:

- Modal **Undang Anggota** → `POST /workspaces/:id/invitations` + `POST /boards/:id/invitations`.
- Halaman **Member** → `GET/PATCH/DELETE /workspaces/:id/members` + board members.
- Tombol **Buat Ruang Kerja** (hanya untuk master) → `POST /workspaces` (button sudah tersedia di dashboard tapi belum dihidupkan).
- Tombol **Buat Papan** → `POST /workspaces/:id/boards`.
- Halaman **Pengaturan Peran & Izin** → `GET /boards/:id/permission-overrides`.
- Semua mutation pakai `createMutationId()` + `getEffectivePermissions` untuk menyembunyikan tombol pada role yang tidak berhak.

Tahap 9 **tidak** menyentuh mutation apa pun. Semua tombol create/edit/delete akan dihidupkan hanya di Tahap 10+.

## 15. Ringkasan Commit

- Commit utama: `feat(tahap-9): add frontend auth and protected layout`.
- File yang ditambah: scaffold SvelteKit di `apps/web/src/**`, `apps/web/static/manifest.webmanifest`, `docs/tahap-9-frontend-auth-protected-layout.md`.
- File yang diubah: `package.json` root (skrip `dev:web`, `build:web`, `typecheck:web`, `check:web`), `README.md` (status & dokumentasi), `.kiro/steering/tahap-tahap.md` (status Tahap 9), `apps/web/package.json` (bump svelte 5.1.16 → 5.28.2), `apps/web/src/app.html` (manifest link), dan `package-lock.json`.
