---
inclusion: always
---

# Steering: Build & Deploy

## Prinsip

1. **Monorepo dengan npm workspaces.** Satu `package.json` root, satu lockfile.
2. **Setiap app/package punya `package.json` sendiri.**
3. **Build reproducible.** Lockfile di-commit, Node version di-pin.
4. **Deploy bertahap.** Worker dulu, frontend mengikuti.
5. **Tidak ada auto-deploy ke production** di awal. Manual deploy sampai pipeline stabil.

## Struktur Monorepo

```
new-trello/
├── apps/
│   ├── web/           # SvelteKit
│   │   └── package.json
│   └── worker/        # Cloudflare Worker
│       └── package.json
├── packages/
│   └── shared/        # types, validators, constants
│       └── package.json
├── migrations/
├── scripts/
├── docs/
├── .kiro/
├── package.json       # root workspaces
└── ...
```

## Package Manager

- **npm** saja (lihat `tech-stack.md`).
- Workspaces di root `package.json`:
  ```json
  "workspaces": ["apps/*", "packages/*"]
  ```
- Node version: **>=20** (LTS). Enforce via `"engines"` di root dan optional `.nvmrc`.
- Install dari root: `npm install`.
- Tambah package spesifik workspace: `npm install <pkg> --workspace=apps/web`.
- Jangan install di sub-folder langsung.

## Skrip Root (kontrak yang sudah ada)

Dari `package.json` root, skrip yang tersedia (placeholder sampai masing-masing tahap):

| Skrip | Fungsi | Aktif pada |
| --- | --- | --- |
| `npm run dev` | Run web + worker paralel | Tahap 9 |
| `npm run dev:web` | SvelteKit dev server | Tahap 9 |
| `npm run dev:worker` | Wrangler dev | Tahap 5 |
| `npm run build` | Build semua workspace | Tahap 9+ |
| `npm run build:web` | Build frontend | Tahap 9 |
| `npm run build:worker` | Bundle Worker | Tahap 5 |
| `npm run lint` | ESLint + Prettier check | Tahap 3+ |
| `npm run typecheck` | `tsc --noEmit` per workspace | Tahap 3+ |
| `npm run test` | Vitest + Playwright | Tahap 16 |
| `npm run migrate` | `wrangler d1 migrations apply` | Tahap 4 |
| `npm run migrate:create` | Generate migration baru | Tahap 4 |
| `npm run seed` | Seed master accounts | Tahap 4/5 |

Skrip dev paralel menggunakan `concurrently` atau `npm-run-all2` (Tahap 9 tentukan salah satu).

## Skrip per Workspace

### `apps/web`

```json
{
  "scripts": {
    "dev": "vite dev",
    "build": "vite build",
    "preview": "vite preview",
    "typecheck": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json"
  }
}
```

### `apps/worker`

```json
{
  "scripts": {
    "dev": "wrangler dev",
    "build": "wrangler deploy --dry-run --outdir=dist",
    "deploy": "wrangler deploy",
    "deploy:staging": "wrangler deploy --env staging",
    "typecheck": "tsc --noEmit"
  }
}
```

### `packages/shared`

```json
{
  "scripts": {
    "build": "tsc",
    "typecheck": "tsc --noEmit",
    "watch": "tsc --watch"
  }
}
```

## Migration D1

Folder: `migrations/`.

### Naming
`{NNNN}_snake_case_desc.sql` (lihat `database-conventions.md`).

### Apply

```bash
# Dev (lokal, SQLite via Wrangler)
wrangler d1 migrations apply new_trello_db --local

# Production
wrangler d1 migrations apply new_trello_db --remote
```

Atau via skrip root (Tahap 4):

```bash
npm run migrate -- --local
npm run migrate -- --remote
```

### Aturan
- Buat migration baru untuk setiap perubahan schema. Jangan edit migration yang sudah apply.
- Tes migration di local D1 sebelum apply ke production.
- Backup data production sebelum migration destructive (Tahap 15+ punya cron backup otomatis).

## Environment Variables

### Dev lokal
- `apps/web/.env.local` — untuk SvelteKit Vite (hanya `PUBLIC_*` yang di-bundle).
- `apps/worker/.dev.vars` — untuk Wrangler dev (baca otomatis oleh Wrangler).
- Root `.env.example` adalah template; jangan isi dengan nilai asli.

### Production
- **Frontend** (Cloudflare Pages atau Firebase Hosting):
  - Set `PUBLIC_*` di dashboard Pages/Hosting.
- **Worker**:
  - Non-secret: `vars` di `wrangler.toml` per environment.
  - Secret: `wrangler secret put <NAME> --env production`.
- **RTDB service account**:
  - Upload JSON content sebagai secret: `wrangler secret put FIREBASE_PRIVATE_KEY`.

### Contoh `wrangler.toml` (draft Tahap 5)

```toml
name = "new-trello-worker"
main = "src/index.ts"
compatibility_date = "2025-01-01"

[[d1_databases]]
binding = "DB"
database_name = "new_trello_db"
database_id = "<from wrangler d1 create>"

[env.staging]
name = "new-trello-worker-staging"
# vars override

[env.production]
name = "new-trello-worker-prod"
# vars override

[triggers]
crons = ["0 2 1 * *", "0 3 * * 0"]

[vars]
PUBLIC_APP_NAME = "New Trello"
```

Secret yang di-set via `wrangler secret put`:
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`
- `IMGBB_API_KEY`
- `IMAGEKIT_PUBLIC_KEY`
- `IMAGEKIT_PRIVATE_KEY`
- `IMAGEKIT_URL_ENDPOINT`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`
- `GOOGLE_SHEETS_BACKUP_SPREADSHEET_ID`

## Cloudflare Worker Deploy

### Prasyarat
- User sudah `wrangler login` (terpenuhi di environment dev sekarang).
- Database D1 sudah dibuat: `wrangler d1 create new_trello_db`.
- Secret sudah di-set via `wrangler secret put`.

### Deploy

```bash
# Dry-run (validasi)
npm run build:worker

# Deploy ke staging
cd apps/worker && npm run deploy:staging

# Deploy ke production (manual confirm)
cd apps/worker && npm run deploy
```

### Cron
- Cron trigger didefinisikan di `wrangler.toml` `[triggers]`.
- Test lokal: `wrangler dev --test-scheduled` (Tahap 15).

## Frontend Deploy

Dua opsi; final di Tahap 16. Siapkan salah satu di Tahap 9+.

### Opsi A: Cloudflare Pages

```bash
# Setup manual
wrangler pages project create new-trello

# Deploy
cd apps/web
npm run build
wrangler pages deploy .svelte-kit/cloudflare
```

- Adapter: `@sveltejs/adapter-cloudflare`.
- Env vars di dashboard.

### Opsi B: Firebase Hosting

```bash
# Setup
firebase init hosting
# pilih apps/web/build sebagai public dir

# Deploy
cd apps/web
npm run build
cd ../.. && firebase deploy --only hosting
```

- Adapter: `@sveltejs/adapter-static` atau `adapter-node` tergantung SSR.
- Keputusan SSR vs static di Tahap 9 (default: adapter-cloudflare untuk kompatibilitas Pages).

**Rekomendasi default: Cloudflare Pages**, karena sinergi dengan Worker dan latensi edge.

## Git Workflow

- **Trunk-based** sederhana:
  - Branch utama: `main`.
  - Feature branch: `tahap-{N}-{slug}` (e.g. `tahap-4-d1-schema`).
  - Merge via PR (self-review kalau solo).
- **GitHub remote**: opsional di Tahap 2; wajib di Tahap 16 (atau saat diminta eksplisit).
- **Pre-commit hook** (Tahap 3+): lint + typecheck.

## Lokal Git (Opsional di Tahap 2)

Boleh jalankan sekarang:

```bash
git init
git add .
git commit -m "chore(tahap-2): bootstrap kiro steering files"
```

Jangan:
- `gh repo create` (tidak membuat remote GitHub sekarang).
- `git push` (tidak ada remote).
- Force push.

## Catatan Khusus

- **Node Node 20+.** Wrangler dan SvelteKit terbaru butuh Node 20.
- **Jangan commit `.wrangler/`**, `.svelte-kit/`, `dist/`, `node_modules/`.
- **Jangan commit `.env`, `.dev.vars`, service account JSON**.
- **CI/CD** (GitHub Actions) disiapkan di Tahap 16, bukan sebelumnya.
- **Rollback strategy**:
  - Worker: `wrangler rollback` atau redeploy versi sebelumnya dari git tag.
  - D1: migration forward-only, rollback = migration baru yang undo.
  - Frontend: Cloudflare Pages punya "rollback to previous deployment" di dashboard.
