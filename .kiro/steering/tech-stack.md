---
inclusion: always
---

# Steering: Tech Stack New Trello

## Stack Wajib

| Lapisan | Teknologi | Catatan |
| --- | --- | --- |
| Frontend framework | **SvelteKit** | Routing, SSR/CSR hybrid, adapter Cloudflare Pages. |
| Styling | **Tailwind CSS** | Utility-first, design tokens konsisten. |
| Frontend language | **TypeScript strict** | `"strict": true` di `tsconfig.json`. |
| Auth provider | **Firebase Auth** | Google Provider, JavaScript SDK di frontend. |
| Backend runtime | **Cloudflare Workers** | Satu-satunya gateway API. |
| Backend router | **Hono.js** | Untuk routing yang rapi di Worker (boleh ditambah middleware bawaan). |
| Database utama | **Cloudflare D1** | SQLite-compatible, source of truth. |
| Query pattern | **Prepared statements** | `db.prepare(...).bind(...)` selalu, tanpa interpolasi. |
| Realtime signaling | **Firebase Realtime Database** | Hanya event envelope, bukan state. |
| Media storage | **ImgBB (primary)** + **ImageKit (fallback)** | API key hanya di Worker. |
| Automation | **Cloudflare Workers Cron Triggers** | Backup bulanan, purge mingguan. |
| Backup tujuan | **Google Sheets API** | Via service account. |
| Hosting frontend | **Firebase Hosting** atau **Cloudflare Pages** | Salah satu, keputusan final di Tahap 16. |
| Hosting backend | **Cloudflare Workers** | Tidak negotiable. |
| Package manager | **npm** | Workspaces di root `package.json`. |
| Monorepo strategy | **npm workspaces** | `apps/*` + `packages/*`. |

## Stack Pendukung (Direncanakan)

| Kebutuhan | Pilihan default | Tahap aktivasi |
| --- | --- | --- |
| Validasi schema | `zod` (di `packages/shared`) | Tahap 2/3 saat shared types ditulis. |
| Drag-and-drop | `svelte-dnd-action` | Tahap 11. |
| JWT verify Firebase | JWKS fetch manual atau `firebase-auth-cloudflare-workers` | Tahap 5. |
| Testing Worker | `vitest` + `miniflare` | Tahap 16. |
| Testing E2E | `@playwright/test` | Tahap 16. |
| Linter | `eslint` + `@typescript-eslint` | Tahap 3+. |
| Formatter | `prettier` | Tahap 3+. |
| ID/UUID | `crypto.randomUUID()` bawaan | Sudah. |

## PWA

- `manifest.json` wajib ada di frontend build (Tahap 9+).
- Service Worker: strategi cache per tipe resource.
  - App shell → stale-while-revalidate.
  - API → network-first, fallback cache.
  - Images → cache-first dengan expiration.
- Target install di Google Chrome desktop dan Android.

## Alasan Pemilihan Stack

- **SvelteKit**: reactivity ringan, bundle kecil, SSR/CSR hybrid, adapter resmi untuk Cloudflare Pages.
- **Tailwind**: iterasi UI cepat, konsistensi desain via tokens, tidak ada CSS lepas.
- **Cloudflare Workers**: latensi rendah global, tidak ada cold start signifikan, cocok untuk auth middleware + permission check yang sering dipanggil.
- **D1**: SQLite-compatible, bisa pakai migration standar, cocok untuk relational schema workspace/board/card.
- **Firebase Auth**: Google Sign-In yang matang, JWKS public untuk verifikasi di Worker tanpa perlu Admin SDK berat.
- **Firebase RTDB**: pub/sub sederhana, native untuk mobile/web, cukup untuk event envelope signaling.
- **ImgBB + ImageKit**: ImgBB murah/free tier, ImageKit CDN + transform, fallback memberi ketahanan.
- **Hono.js**: router modern, type-safe, ringan, cocok untuk Workers.

## Aturan Ketat Stack

1. **Jangan ganti stack tanpa instruksi eksplisit** dari product owner.
2. **Jangan tambah state management library** (Redux, MobX, Zustand). Gunakan Svelte stores bawaan.
3. **Jangan tambah ORM** (Prisma, Drizzle, Kysely) tanpa persetujuan. Gunakan prepared statements D1 langsung di Tahap 4; evaluasi Kysely/Drizzle boleh dilakukan di review arsitektur Tahap 16.
4. **Jangan tambah Firebase Firestore**. Realtime tetap via RTDB.
5. **Jangan pakai Supabase, PlanetScale, Neon, Turso, atau database cloud lain.** D1 adalah satu-satunya database.
6. **Jangan pakai Next.js, Nuxt, Remix, SolidStart, Qwik, Astro.** Frontend adalah SvelteKit.
7. **Jangan pakai React atau Vue komponen** di SvelteKit.
8. **Jangan pakai CSS framework lain** (Bootstrap, Bulma, Chakra, MUI). Tailwind saja.
9. **Jangan ganti Firebase Auth** dengan Auth0, Clerk, Supabase Auth, NextAuth, dll.
10. **Jangan pakai WebSocket kustom** untuk realtime. RTDB + polling fallback jika perlu.
11. **Jangan deploy backend di Vercel/Netlify/Deno Deploy.** Backend di Cloudflare Workers.
12. **Jangan ganti ImgBB/ImageKit dengan S3/R2** tanpa approval; R2 boleh dievaluasi di Tahap 16.
13. **Jangan ganti Google Sheets** sebagai target backup tanpa approval.
14. **Jangan pakai Yarn/Pnpm** tanpa approval. Default `npm` workspaces.

## Checklist Sebelum Menambah Dependency Baru

Sebelum `npm install <package>`:

- [ ] Apakah package ini menggantikan stack utama? → Jika ya, **jangan install**.
- [ ] Apakah ada alternatif bawaan SvelteKit/Hono/D1? → Coba pakai dulu.
- [ ] Apakah package aktif dimaintain? → Cek last publish < 6 bulan, bukan typosquatting.
- [ ] Apakah versi di-pin exact? → Jangan pakai `^` atau `~` untuk package baru.
- [ ] Catat alasan install di PR/commit message.
