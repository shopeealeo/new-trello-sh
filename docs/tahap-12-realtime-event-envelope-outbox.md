# Tahap 12 — Realtime Event Envelope, Outbox Publisher, dan Firebase RTDB Signaling

> Laporan teknis Tahap 12. Scope: realtime signaling via Firebase RTDB, publisher Worker yang membaca `realtime_outbox` → RTDB, subscriber frontend per papan, dedupe + own-mutation ignore + conflict handling. Tidak ada media/Telegram/chat/cron runtime — tetap di tahap berikutnya.

## 1. Ringkasan Tahap 12

Tahap 12 menyambungkan outbox Tahap 7–11 ke Firebase Realtime Database dan frontend subscriber. Alur end-to-end:

1. Mutation Worker menulis `realtime_outbox` (sudah ada sejak Tahap 7).
2. Endpoint internal `POST /internal/realtime/publish` (dilindungi header `X-Realtime-Publisher-Secret`) menjalankan `publishPendingRealtimeOutbox`: baca row pending/failed, validasi envelope via shared validator, lalu PUT ke `/events/workspaces/{ws}/{event_id}.json` dan/atau `/events/boards/{board_id}/{event_id}.json`.
3. Firebase RTDB menyimpan envelope sebagai payload JSON. Tidak ada state aplikasi di RTDB.
4. Subscriber frontend (`apps/web/src/lib/firebase/realtime.ts`) mendengarkan `onChildAdded` untuk workspace + board aktif. Envelope divalidasi, dedupe via `event_id`, diabaikan bila `mutation_id` milik sendiri.
5. Event list/card diterapkan ke `kanbanStore` via fungsi murni `applyRemoteEnvelope`. Event workspace/board/member memicu `sessionStore.refresh()`.
6. Saat revision basi atau payload tidak cukup, frontend melakukan `refetch` Kanban — bukan refetch ping dari server.

## 2. Kenapa Firebase RTDB Hanya Signaling

- RTDB hanya menampung envelope (tiap key = event_id). Tidak menampung daftar kartu, anggota, papan. Semua state ada di D1.
- RTDB rules membuat `.write = false` dari client; hanya Worker yang menulis via service account.
- Jika RTDB bermasalah, user tetap bisa memakai aplikasi (D1 + refetch).

## 3. D1 Tetap Source of Truth

Frontend menerapkan event realtime ke snapshot lokal tapi tetap mempercayai `server_revision`. Bila conflict, `kanbanStore.refetch()` memanggil `GET /boards/:id/kanban` — yang sumbernya D1.

## 4. Event Envelope Final

Definisi canonical: `packages/shared/src/realtime.ts`.

```ts
{
  schema_version: 1,
  event_id: string,           // UUID-ish
  mutation_id: string | null, // UUID mutation dari frontend (untuk own-ignore)
  workspace_id: string,       // wajib
  board_id: string | null,    // null untuk event workspace-level
  entity_type: 'workspace' | 'board' | 'list' | 'card' | 'comment'
             | 'attachment' | 'member' | 'permission'
             | 'workspace_member' | 'board_member'
             | 'workspace_invitation' | 'board_invitation'
             | 'board_permission',
  entity_id: string,
  action: 'created' | 'updated' | 'moved' | 'archived' | 'restored'
        | 'deleted' | 'commented' | 'permission_changed',
  payload: object,            // info tambahan (to_list_id, from_position, ...)
  before: object,             // snapshot kolom relevan sebelum mutation
  after: object,              // snapshot kolom relevan sesudah mutation
  actor_id: string | null,
  actor_name: string | null,  // snapshot nama saat event (no join)
  server_revision: number | null,
  server_created_at: number,  // unix millis
  deep_link_uri: string | null // wajib relatif path (tidak boleh https://...)
}
```

Aturan validasi: `validateRealtimeEventEnvelope()`. Aturan ekstra:

- `deep_link_uri` **wajib relatif**. Absolute URL / scheme eksternal ditolak (guard terhadap phishing yang menyamar sebagai envelope).
- `workspace_id` kosong → envelope skipped permanen oleh publisher.

## 5. RTDB Path Design

```
/events/workspaces/{workspace_id}/{event_id}
/events/boards/{board_id}/{event_id}
```

- Event workspace-level (`board_id=null`) ditulis hanya ke `/events/workspaces/.../`.
- Event board-level ditulis ke **keduanya** supaya sidebar workspace + kanban board sama-sama update.
- Key = `event_id` agar PUT ulang identik (idempotent).

## 6. Outbox Publisher

File: `apps/worker/src/realtime/outbox-publisher.ts`.

- `publishPendingRealtimeOutbox(env, options?)` — ambil row `pending` + row `failed` yang `attempts < max`, per batch 50 (default), urut `created_at ASC`.
- Tiap row: parse envelope → kalau rusak permanen → `status='skipped'`; kalau valid → PUT ke RTDB via `firebase-rtdb-client.ts`.
- Sukses: `status='published', published_at=now, attempts++, last_error=NULL`.
- Gagal: `attempts++, last_error=<message>`; attempts = max → `status='skipped'`, lainnya `status='failed'`.
- Return `PublishSummary { total, published, failed, skipped, published_event_ids }`.

Tidak ada double-publish: key PUT adalah `event_id`, sehingga retry pada row yang sama hanya menulis ulang record identik.

## 7. Publisher Route Internal

`POST /internal/realtime/publish`

Header: `X-Realtime-Publisher-Secret: <REALTIME_PUBLISHER_SECRET>`.

- Header kosong / salah → `401 "Akses publisher realtime ditolak."` (Bahasa Indonesia).
- Endpoint tidak memakai Firebase Auth user — memang didesain untuk cron/internal tooling.
- Tidak di-expose ke UI. `apps/web/**` tidak memanggil endpoint ini.
- Tahap 15 dapat memasang cron untuk memanggilnya periodik; Tahap 12 cukup manual/dev.

## 8. Service Account / OAuth Strategy

File: `apps/worker/src/realtime/firebase-service-account.ts`.

- Worker tidak memakai Firebase Admin SDK (tidak sepenuhnya kompatibel dengan Cloudflare Workers).
- Service account JWT dibangun via `jose` (dependency yang sudah dipakai Tahap 5) dengan claim `{ iss: client_email, sub: client_email, aud: oauth2.googleapis.com/token, scope: firebase.database + userinfo.email }`.
- Di-exchange ke `oauth2.googleapis.com/token` → `access_token`. Token di-cache sampai 60 detik sebelum expiry.
- `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` disimpan via `wrangler secret put`. **Tidak pernah** ada di frontend atau repo.

Private key mendukung format `\n` ter-escape (dari wrangler secret put) dan newline literal.

## 9. Retry Policy

Konfigurasi via Env:

- `REALTIME_PUBLISH_BATCH_SIZE` (default 50).
- `REALTIME_MAX_ATTEMPTS` (default 5).
- `REALTIME_PUBLISHER_ENABLED` (default true). Kalau false, `runRealtimePublisherOnce` short-circuit.

Row yang failed dengan attempts ≥ max otomatis menjadi `skipped`. `last_error` dipotong 1024 karakter. Tidak ada logging berisik di hot path.

## 10. No Refetch Ping Rule

Envelope selalu membawa `entity_id`, `payload`, `before`, `after`, dan `server_revision`. Frontend mem-patch state lokal langsung. Refetch hanya dipakai sebagai fallback (conflict / payload kurang lengkap). Static guard `realtime-static.test.ts` memastikan shared types tetap memiliki field `entity_type`, `before`, `after`, `server_revision`.

## 11. Client Subscriber

File: `apps/web/src/lib/firebase/realtime.ts` + `apps/web/src/lib/stores/realtime-store.ts`.

- SDK: `firebase/database` (sudah bagian dari dep `firebase` Tahap 9).
- `subscribeToBoardEvents(boardId, onEvent)` — `onChildAdded` di `/events/boards/{id}`.
- `subscribeToWorkspaceEvents(workspaceId, onEvent)` — `onChildAdded` di `/events/workspaces/{id}`.
- Keduanya juga memasang listener `/.info/connected` → memperbarui `RealtimeConnectionStatus` di store.
- Frontend tidak pernah memanggil `set / push / update` di path `/events` (guard oleh test).

`realtimeStore.startBoardRealtime({ workspaceId, boardId })` dipanggil halaman papan, `stopAll()` saat route destroy.

## 12. Dedupe `event_id`

`kanbanStore` menyimpan `processedEventIds` (Map dengan TTL ukuran, dibuang 10% tertua saat > 1000 entri). Sebelum apply, `applyRemoteEnvelope` memeriksa set ini dan mengembalikan `duplicate_event` bila event sudah pernah diproses.

## 13. Ignore Own `mutation_id`

Saat frontend menjalankan mutation optimistic, `withOptimistic` memanggil `rememberMutationId(mutationId)`. Event RTDB yang datang dengan `mutation_id` itu dikembalikan sebagai `own_mutation` tanpa re-apply. Setelah beberapa detik, ID dibuang (TTL 30 detik) agar tidak mengunci memori. Sayangnya, kode di Tahap 11 men-generate mutation_id di dalam API functions — untuk Tahap 12 kami menambahkan parameter `mutationId` opsional di `withOptimistic` yang dipanggil eksplisit bila caller mau mendaftarkannya. Integrasi penuh ke semua mutation dapat ditambahkan bertahap tanpa breaking change.

Untuk konsistensi cepat, komponen yang paling rentan echo (drag list/card) bisa dipasang ke register. Tahap 12 telah menyiapkan API `kanbanStore.registerLocalMutation(mutationId)` dan `acknowledgeMutation(mutationId)` untuk dipakai caller future.

## 14. `server_revision` Conflict Handling

`applyRemoteEnvelope` membandingkan `envelope.server_revision` dengan revision lokal:

- `envelope.server_revision <= local.server_revision` → `stale_revision`, skip.
- `envelope.server_revision == local.server_revision + 1` dan payload cukup → apply.
- Entity tidak dikenal lokal + payload cukup → insert (created/moved).
- Entity tidak dikenal / payload kurang → `needs_refetch` → `kanbanStore.refetchBecauseOfRealtimeConflict(reason)` memanggil `load(boardId)`.

## 15. Apply Event ke `kanbanStore`

File: `apps/web/src/lib/stores/kanban-realtime-apply.ts` (pure function) + `apps/web/src/lib/stores/kanban-store.ts` (wiring).

- List events: `created` (insert + sort), `updated` (patch name), `moved` (update position + sort), `archived`/`deleted` (hapus dari view), `restored` (update atau refetch).
- Card events: `created` (insert ke list target + sort), `updated` (patch field), `moved` (hapus dari list asal + insert ke list target + sort), `archived`/`deleted` (hapus dari view), `restored` (patch status atau refetch).
- Selalu sort via `sortByPosition`.
- Entity lain (komentar, attachment, chat, media) belum di-handle di Tahap 12 — diabaikan atau memicu `sessionStore.refresh()` untuk event membership/permission.

## 16. Workspace/Board Event Handling

Event non-Kanban (`workspace`, `board`, `workspace_member`, `board_member`, `workspace_invitation`, `board_invitation`, `board_permission`, `member`, `permission`) memicu `sessionStore.refresh()` sehingga:

- Sidebar `visible_workspaces` / `visible_boards` dibarui.
- Permission snapshot di `permissionStore` invalidate lewat re-load lazy berikutnya.

Strategi ini lebih ringan daripada memelihara cache per-entity di sini.

## 17. Realtime UI Status

`RealtimeStatusBadge.svelte` dipasang di header papan. Status Bahasa Indonesia:

- `idle` → "Tidak aktif"
- `connecting` → "Menghubungkan..."
- `connected` → "Terhubung"
- `reconnecting` → "Menghubungkan ulang..."
- `disconnected` → "Koneksi realtime terputus"
- `error` → "Realtime bermasalah"

Toast hanya dimunculkan untuk konflik (memuat ulang) — tidak untuk setiap event movement, agar tidak noisy.

## 18. Firebase RTDB Rules Draft

File: `docs/firebase-rtdb-rules-draft.json`.

Ringkasan:
- `.read = false`, `.write = false` default.
- `/events/workspaces/{workspace_id}` dan `/events/boards/{board_id}` memberi `.read = auth != null` untuk MVP.
- `.write = false` di semua path — hanya Worker (via service account) yang menulis.
- Validasi field dasar via `.validate` pada event payload.

**Risiko & rencana hardening Tahap 16:**

- Read broad-authenticated berarti siapa pun yang login Firebase bisa membaca envelope milik workspace/board manapun (namun hanya berisi metadata; D1 tetap proteksi state). Untuk production, Worker harus menulis index `/memberIndex/{workspace_id}/{user_id}: true` dan `/boardAccessIndex/{board_id}/{user_id}: true`, lalu rules `.read` mengecek index tersebut.
- Indeks dikelola oleh Worker saat membership diubah (invitation accepted / removed). Tahap 12 tidak membangun indeks ini.
- Dokumentasi ini menandai itu sebagai TODO Tahap 16 deployment.

## 19. Tests

- `apps/worker/src/realtime/__tests__/event-envelope.test.ts` — 9 kasus validator (schema_version, event_id, workspace_id, board_id, deep_link, entity_type, mutation_id, JSON parse).
- `apps/worker/src/realtime/__tests__/outbox-publisher.test.ts` — 6 kasus publisher (pending→published, already published skip, failed retry, envelope rusak skipped, non-terminal failed, terminal → skipped).
- `apps/worker/src/realtime/__tests__/firebase-rtdb-client.test.ts` — 3 kasus path builder.
- `apps/worker/src/realtime/__tests__/realtime-static.test.ts` — 5 guard: publisher secret + Bahasa Indonesia, no FIREBASE_PRIVATE_KEY di frontend, no client write ke `/events`, PUT method idempotent, envelope tidak refetch-ping.
- `apps/worker/src/realtime/__tests__/kanban-apply.test.ts` — 7 guard pada source frontend: `applyRemoteEnvelope` diekspor, dedupe event_id, ignore own mutation_id, stale revision, needs_refetch untuk payload kurang, realtime-store Bahasa Indonesia, no client write.

Total worker: **230 tests pass** (199 baseline Tahap 11 + 31 baru Tahap 12).

## 20. Batasan Tahap 12

- Frontend belum mendaftarkan `mutation_id` lokal ke semua mutation (infrastructure sudah siap; integrasi per-mutation dapat ditambah lintas komponen tanpa breaking change). Praktiknya, optimistic apply di Tahap 11 sudah merge server response, jadi echo event yang datang setelahnya hanya memicu `stale_revision` (tidak double-apply).
- RTDB rules masih broad authenticated read. Index membership akan dibangun pada Tahap 16.
- Publisher tidak memasang cron otomatis. Dipanggil manual via endpoint internal (atau cron Tahap 15).
- Tidak ada presence system (`/client_presence`).
- Tidak ada offline retry queue di frontend.

## 21. Kesiapan Tahap 13

Tahap 13 akan membangun Activity Log UI + Command Center. Fondasi siap: setiap mutation Tahap 7–11 sudah menulis `activity_logs` dengan deep_link_uri, dan Tahap 12 menulis envelope dengan field deep_link_uri yang sudah divalidasi relatif.

Yang akan dikerjakan Tahap 13:

- `GET /workspaces/:id/activity`, `GET /boards/:id/activity`, `GET /cards/:id/activity` + filter.
- UI timeline aktivitas per papan / ruang kerja.
- Command Center (Cmd+K) untuk navigasi + quick action.
- Komentar kartu dasar (related ke activity).
- Tidak ada media upload runtime.
