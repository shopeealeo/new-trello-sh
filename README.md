# New Trello

Aplikasi manajemen proyek real-time bergaya Kanban, terinspirasi dari Trello dan Cicle, dengan penekanan pada sistem permission yang kuat, undangan berbasis board, activity log, optimistic UI, dan arsitektur edge-first.

> Status project: **Tahap 16 selesai — v1.0.0 production-ready checklist tersedia**
> Roadmap utama 1–16 selesai. Keputusan deployment final: **Cloudflare Pages** (frontend) + **Cloudflare Workers** (backend) + **D1** + **R2** + **Firebase Auth & RTDB** + **Google Sheets via Apps Script** (arsip) + **Telegram Bot** (operasional). Worker menambahkan security headers global, rate limit ringan untuk endpoint sensitif, endpoint `/internal/realtime/sync-access-index` untuk mensinkronisasi access index RTDB dari D1, verifikasi backup per-tabel (purge wajib `backup_verified=1`), Telegram dedupe 10 menit, dan `cleanup-job` dengan jumlah baris akurat. RTDB rules produksi (`docs/firebase-rtdb-rules-production.json`) menolak semua client write dan memakai `/access/...` index untuk gate read. `apps/web/static/_headers` mengunci header keamanan frontend untuk Pages. 351 unit tests Worker pass, Vite build sukses, `wrangler deploy --dry-run` sukses (bundle ~540 KiB / gzip ~98 KiB), typecheck 0 error / 0 warning.

---

## Ringkasan Produk

New Trello adalah web app manajemen kerja modern dengan fitur-fitur berikut (target akhir, dibangun bertahap):

- Workspace, Board, List, Card dengan Kanban drag-and-drop
- Login Google via Firebase Auth
- Sistem master account (hanya email tertentu yang bisa membuat workspace; bukan super admin global)
- Undangan berbasis Gmail (level workspace atau level board)
- Permission per workspace dan per board (override board-level)
- User bisa dibatasi hanya melihat board tertentu
- Activity log dan audit log lengkap
- Realtime update via Firebase Realtime Database (signaling only)
- Optimistic UI untuk interaksi cepat
- Media upload (ImgBB primary, ImageKit fallback)
- Backup berkala ke Google Sheets
- Command center
- UI/UX modern dalam **Bahasa Indonesia**

---

## Target Stack

| Lapisan | Teknologi |
| --- | --- |
| Frontend | SvelteKit + Tailwind CSS |
| Auth | Firebase Auth (Google Provider) |
| Backend API | Cloudflare Workers (opsional Hono.js untuk routing) |
| Database utama | Cloudflare D1 (source of truth) |
| Realtime signaling | Firebase Realtime Database (event envelope, bukan database utama) |
| Media storage | ImgBB (primary), ImageKit (fallback) — metadata di D1 |
| Automation | Cloudflare Workers Cron Triggers |
| Backup | Google Sheets API (bulanan) |
| Hosting frontend | Firebase Hosting atau Cloudflare Pages |

---

## Struktur Repository

```
new-trello/
├── apps/
│   ├── web/            # SvelteKit frontend (Tahap 9+)
│   └── worker/         # Cloudflare Worker backend (Tahap 5+)
├── packages/
│   └── shared/         # Shared types, permission keys, event envelope types
├── migrations/         # D1 SQL migrations (Tahap 4+)
├── scripts/            # Utility scripts (seed, deploy, backup helpers)
├── docs/               # Dokumentasi teknis dan blueprint tahap
├── .kiro/
│   └── steering/       # Kiro steering files (akan diisi di Tahap 2)
├── .env.example        # Template environment variables
├── .gitignore
├── package.json        # Root monorepo (npm workspaces)
└── README.md
```

---

## Aturan Bahasa

Aplikasi ini **wajib menggunakan Bahasa Indonesia** untuk seluruh teks yang dilihat pengguna:

- Teks tombol, pesan error, halaman login, dashboard, empty state, modal undangan, pengaturan role/akses, activity log user-facing, teks onboarding, dan dokumentasi untuk user.

Namun **Bahasa Inggris tetap digunakan** untuk:

- Nama variabel, nama fungsi, nama file, nama tabel database, nama kolom, dan komentar teknis developer.

---

## Cara Development (Rencana)

> Catatan: perintah berikut belum bisa dijalankan di Tahap 1 karena dependencies dan source code belum dipasang. Ini adalah kontrak skrip yang akan diaktifkan pada tahap-tahap berikutnya.

```bash
# Install dependencies (root + workspaces)
npm install

# Jalankan Worker lokal via Wrangler
npm run dev:worker

# Jalankan frontend SvelteKit (aktif Tahap 9+)
npm run dev:web

# Typecheck Worker + Web
npm run typecheck
npm run typecheck:worker
npm run typecheck:web

# svelte-check (tanpa --fail-on-warnings)
npm run check:web

# Build Worker (dry-run)
npm run build:worker

# Build frontend SvelteKit
npm run build:web

# Apply D1 migration lokal
npm run migrate:local

# Apply D1 migration remote (production)
npm run migrate:remote

# Build Worker (dry-run untuk validasi bundle)
npm run build:worker

# Test Worker (vitest)
npm run test:worker

# Deploy Worker
npm run deploy:worker

# Seed master account (print SQL, aman)
MASTER_ACCOUNT_EMAILS="master@example.com" npm run seed:master -- --print-sql
```

---

## Dokumentasi

- Blueprint lengkap: `docs/tahap-1-blueprint-project.md`
- Spec master account: `docs/tahap-3-spec-master-account.md`
- Spec sistem undangan: `docs/tahap-3-spec-invitation-system.md`
- Spec permission model: `docs/tahap-3-spec-permission-model.md`
- Spec D1 schema + data lifecycle: `docs/tahap-4-d1-database-schema.md`
- Spec backup GAS + Telegram contract: `docs/tahap-4-backup-gas-telegram-contract.md`
- Spec media capture + chat + tag routing (addendum 4.1): `docs/tahap-4-1-media-chat-routing-design.md`
- Spec Firebase Auth + user mapping (Tahap 5): `docs/tahap-5-auth-user-mapping.md`
- Spec permission engine + middleware (Tahap 6): `docs/tahap-6-permission-engine.md`
- Spec workspace + invitation API (Tahap 7): `docs/tahap-7-workspace-invitation-api.md`
- Spec board + board-scoped invitation API (Tahap 8): `docs/tahap-8-board-scoped-invitation-api.md`
- Spec frontend auth + protected layout (Tahap 9): `docs/tahap-9-frontend-auth-protected-layout.md`
- Spec workspace/board/member/invite UI (Tahap 10): `docs/tahap-10-workspace-board-member-invite-ui.md`
- Spec Kanban MVP + List/Card API (Tahap 11): `docs/tahap-11-kanban-mvp-optimistic-ui.md`
- Spec realtime event envelope + outbox publisher (Tahap 12): `docs/tahap-12-realtime-event-envelope-outbox.md`
- Spec activity log + Pusat Perintah + komentar kartu dasar (Tahap 13): `docs/tahap-13-activity-log-command-center.md`
- Spec media upload R2 + ImgBB + ImageKit fallback (Tahap 14): `docs/tahap-14-media-upload-imgbb-imagekit.md`
- Spec cron + backup GAS + purge + Telegram operational (Tahap 15): `docs/tahap-15-cron-backup-purge-telegram.md`
- Spec production readiness + release v1.0.0 (Tahap 16): `docs/tahap-16-production-readiness.md`
- Runbook operasi production: `docs/production-runbook.md`
- Release notes v1.0.0: `docs/release-notes-v1.0.0.md`
- RTDB rules produksi: `docs/firebase-rtdb-rules-production.json`
- Setup Google Apps Script Web App backup: `docs/google-apps-script-backup-webapp.md`
- Template Apps Script siap deploy: `scripts/google-apps-script/backup-webapp.gs`
- Draft Firebase RTDB rules MVP (Tahap 12): `docs/firebase-rtdb-rules-draft.json`
- Migration awal: `migrations/0001_init.sql`
- Migration 4.1 (media/chat/routing): `migrations/0002_media_chat_routing.sql`
- Rencana tahap-tahap berikutnya tercantum di blueprint.

---

## Status Pengembangan

- [x] Tahap 1 — Blueprint & Inisialisasi Fondasi
- [x] Tahap 2 — Kiro Steering Files
- [x] Tahap 3 — Product Spec: Master Account, Invite, Permission
- [x] Tahap 4 — D1 Database Schema
- [x] Tahap 4.1 — Media Capture, R2, Telegram, Chat Room, Tag Routing (addendum)
- [x] Tahap 5 — Firebase Auth Verification & User Mapping
- [x] Tahap 6 — Permission Engine
- [x] Tahap 7 — Workspace & Invitation API
- [x] Tahap 8 — Board & Board-Scoped Invite API
- [x] Tahap 9 — Frontend Auth & Protected Layout
- [x] Tahap 10 — Workspace, Board, Member, Invite UI
- [x] Tahap 11 — Kanban MVP Optimistic UI
- [x] Tahap 12 — Realtime Event Envelope & Outbox
- [x] Tahap 13 — Activity Log & Command Center
- [x] Tahap 14 — Media Upload (ImgBB + ImageKit Fallback)
- [x] Tahap 15 — Cron Backup, Google Sheets Export, Data Retention
- [x] Tahap 16 — Testing, Security Review, Deployment (v1.0.0 checklist)

---

## Lisensi

Belum ditentukan. Akan ditetapkan pada Tahap 16.
