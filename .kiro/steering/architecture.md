---
inclusion: always
---

# Steering: Arsitektur New Trello

## Prinsip Inti

1. **D1 adalah source of truth.** Semua state aplikasi yang penting hidup di D1.
2. **Worker adalah satu-satunya gatekeeper API.** Frontend tidak pernah akses D1, RTDB write, atau external service langsung.
3. **Firebase Auth hanya untuk identitas.** Otorisasi ada di Worker, bukan di Firebase.
4. **Firebase RTDB hanya untuk signaling.** Tidak boleh menyimpan state utama.
5. **ImgBB/ImageKit hanya media provider.** Metadata tetap di D1.
6. **Google Sheets hanya untuk backup/export.** Bukan database aktif, bukan source of truth sekunder.
7. **Edge-first.** Semua backend logic berjalan di Cloudflare Workers.
8. **Stateless server.** Worker tidak menyimpan session; ID token diverifikasi setiap request (dengan cache JWKS).

## Diagram Aliran Tinggi

```
┌─────────────────────────────┐
│  Browser / PWA              │
│  SvelteKit + Tailwind       │
│  - Svelte stores            │
│  - IndexedDB cache          │
│  - Firebase Auth SDK        │
│  - RTDB subscribe (read)    │
└──────────────┬──────────────┘
               │
               │ HTTPS + Authorization: Bearer <ID token>
               ▼
┌─────────────────────────────┐         ┌─────────────────────────────┐
│  Cloudflare Worker          │◀──SQL──▶│  Cloudflare D1              │
│  (Hono.js)                  │         │  (SOURCE OF TRUTH)          │
│                             │         │                             │
│  Pipeline per request:      │         │  Tables:                    │
│  1. CORS + rate limit       │         │  - master_accounts          │
│  2. Verify ID token (JWKS)  │         │  - users                    │
│  3. Load user context       │         │  - workspaces               │
│  4. Load resource           │         │  - workspace_members        │
│  5. Check permission        │         │  - boards                   │
│  6. Transaction:            │         │  - board_members            │
│     - mutation              │         │  - board_permission_overrides│
│     - activity_logs insert  │         │  - invitations              │
│     - realtime_outbox insert│         │  - lists, cards, comments   │
│  7. Respond JSON            │         │  - attachments (metadata)   │
│  8. Trigger outbox publisher│         │  - activity_logs            │
└──────────────┬──────────────┘         │  - realtime_outbox          │
               │                         │  - backup_runs, purge_runs  │
               │ Publish envelope        └─────────────────────────────┘
               ▼
┌─────────────────────────────┐
│  Firebase Realtime Database │  ◀──── Frontend subscribes per board
│  (SIGNALING ONLY)           │        Frontend reconciles via Worker fetch
│  /events/{ws}/{board}/{ev}  │
└─────────────────────────────┘

┌─────────────────────────────┐         ┌─────────────────────────────┐
│  Cloudflare Worker Cron     │────────▶│  External Services          │
│  Triggers                   │         │  - Google Sheets (backup)   │
│  - 0 2 1 * *  backup        │         │  - ImgBB (upload primary)   │
│  - 0 3 * * 0  purge         │         │  - ImageKit (fallback)      │
└─────────────────────────────┘         └─────────────────────────────┘
```

## Mutation Flow (Wajib Diikuti)

Semua mutation (create/update/move/archive/delete) mengikuti pipeline yang sama:

```
Frontend:
  1. Generate mutation_id (UUID) dan entity_id (UUID jika create).
  2. Optimistic update ke Svelte store (status='pending').
  3. POST ke Worker endpoint dengan body berisi mutation_id + data.
  4. Simultaneously subscribe RTDB untuk board terkait.

Worker:
  5. Middleware: CORS + rate limit + verify ID token + load user context.
  6. Load resource yang akan dimutasi (untuk cek version & before-state).
  7. Check permission via permission engine.
  8. Begin transaction (D1 batch):
     a. Insert/Update mutation sesuai action.
     b. Insert activity_logs (action, actor, before_json, after_json, deep_link).
     c. Insert realtime_outbox (envelope payload).
  9. Commit transaction.
  10. Trigger publisher (inline atau via Durable Object / queue) untuk RTDB.
  11. Respond JSON dengan after-state + mutation_id.

Frontend:
  12. Jika sukses → tandai status='confirmed' di store.
  13. Jika gagal → rollback state, tampilkan toast Bahasa Indonesia.
  14. Ketika event RTDB tiba dengan mutation_id yang cocok → abaikan (sudah applied).
  15. Ketika event RTDB tiba dari user lain → merge ke store.
```

## Event Flow (Realtime)

```
Worker setelah mutation sukses:
  1. Publisher membaca realtime_outbox (urut created_at).
  2. Write envelope ke RTDB path /events/{workspace_id}/{board_id}/{event_id}.
  3. Tandai outbox row sebagai 'published'.
  4. TTL cleanup per cron.

Frontend subscribe:
  1. Saat user buka board, subscribe /events/{ws}/{board}.
  2. Untuk setiap event baru:
     a. Jika mutation_id ada di local pending set → ignore (own mutation).
     b. Jika event.server_revision <= local state version → ignore.
     c. Jika action kenal dan payload cukup → optimistic patch store.
     d. Jika action tidak kenal atau payload kurang → fetch ulang dari Worker.
```

## Upload Flow

```
Frontend:
  1. Pilih file, validasi MIME + size client-side.
  2. POST multipart ke Worker /uploads dengan card_id + action_id.

Worker:
  3. Verify + permission card.upload_attachment.
  4. Validasi ulang MIME, size, sanitize filename.
  5. Try upload ke ImgBB.
     - Sukses → simpan metadata di attachments (provider='imgbb').
     - Gagal → fallback ke ImageKit.
  6. Try ImageKit.
     - Sukses → simpan metadata (provider='imagekit').
     - Gagal → respond error Bahasa Indonesia.
  7. Insert activity_logs + realtime_outbox dalam transaksi yang sama.
  8. Respond metadata ke frontend.
```

## Cron Flow

```
Monthly backup (0 2 1 * *):
  1. Worker Cron handler aktif.
  2. Insert backup_runs (status='running').
  3. Export per workspace: tabel inti → Google Sheets (via service account).
  4. Update backup_runs (status, duration, rows_exported).
  5. Insert activity_logs (action='system.backup.completed').

Weekly purge (0 3 * * 0):
  1. Insert purge_runs (status='running').
  2. Retention:
     - activity_logs > 12 bulan → arsip + hapus.
     - realtime_outbox published > 7 hari → hapus.
     - invitations expired > 90 hari → hapus.
     - soft-deleted cards > 30 hari → hard delete + hapus attachment.
     - soft-deleted boards > 90 hari → hard delete cascade.
  3. Update purge_runs.
  4. Insert activity_logs (action='system.purge.completed').
```

## Folder Architecture Target

```
new-trello/
├── apps/
│   ├── web/                       # SvelteKit frontend
│   │   ├── src/
│   │   │   ├── routes/            # Pages & API-free endpoints
│   │   │   │   ├── (public)/      # login, accept invitation
│   │   │   │   └── (app)/         # protected, require auth
│   │   │   ├── lib/
│   │   │   │   ├── api/           # fetch wrappers ke Worker
│   │   │   │   ├── auth/          # Firebase Auth client
│   │   │   │   ├── stores/        # Svelte stores
│   │   │   │   ├── components/    # reusable components
│   │   │   │   ├── realtime/      # RTDB subscribe helpers
│   │   │   │   ├── i18n/          # string Bahasa Indonesia
│   │   │   │   └── utils/
│   │   │   └── app.html
│   │   └── static/
│   │
│   └── worker/                    # Cloudflare Worker backend
│       ├── src/
│       │   ├── index.ts           # Hono app + export default
│       │   ├── routes/
│       │   │   ├── auth.ts
│       │   │   ├── workspaces.ts
│       │   │   ├── boards.ts
│       │   │   ├── lists.ts
│       │   │   ├── cards.ts
│       │   │   ├── invitations.ts
│       │   │   ├── uploads.ts
│       │   │   └── activity.ts
│       │   ├── middleware/
│       │   │   ├── cors.ts
│       │   │   ├── ratelimit.ts
│       │   │   ├── auth.ts        # verify ID token
│       │   │   └── userContext.ts
│       │   ├── services/
│       │   │   ├── permission.ts  # permission engine
│       │   │   ├── activityLog.ts
│       │   │   ├── realtime.ts    # outbox + publisher
│       │   │   ├── upload.ts      # ImgBB + ImageKit
│       │   │   └── backup.ts
│       │   ├── db/
│       │   │   ├── client.ts
│       │   │   └── queries/       # satu file per entitas
│       │   ├── cron/
│       │   │   ├── backup.ts
│       │   │   └── purge.ts
│       │   └── utils/
│       └── wrangler.toml
│
├── packages/
│   └── shared/                    # dipakai web + worker
│       ├── src/
│       │   ├── types/             # entity types
│       │   ├── permissions/       # permission keys + matrix
│       │   ├── events/            # event envelope type + builder
│       │   ├── constants/         # role, action, etc
│       │   └── validators/        # zod schemas
│       └── package.json
│
├── migrations/                    # D1 SQL
│   ├── 0001_init.sql
│   └── (selanjutnya)
│
├── scripts/                       # CLI utilities
├── docs/
└── .kiro/steering/
```

## Aturan Arsitektur

1. **Frontend tidak boleh**: akses D1, write ke RTDB, hit ImgBB/ImageKit/Google Sheets langsung, menyimpan secret.
2. **Worker wajib**: verifikasi token setiap request protected, cek permission sebelum mutation, tulis activity_logs dalam transaksi yang sama.
3. **RTDB wajib**: read-only untuk member board (rules ketat), write hanya dari Worker (via service account).
4. **Publisher RTDB boleh** inline atau dipisah (Durable Object / queue). Yang penting: at-least-once delivery dan idempotent via `event_id`.
5. **Semua service external** (ImgBB, ImageKit, Google Sheets) diakses via Worker, tidak pernah dari frontend.
6. **Retry + circuit breaker** untuk service external; fallback wajib ada sesuai flow.
7. **Jangan tambah layer baru** (API gateway lain, proxy, BFF tambahan) tanpa approval.
