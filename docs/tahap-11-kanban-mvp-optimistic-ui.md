# Tahap 11 — Kanban MVP Optimistic UI

> Laporan teknis Tahap 11. Scope: backend List/Card API + snapshot Kanban + utility posisi + optimistic UI drag-and-drop. Tidak ada Firebase RTDB publisher, media upload runtime, atau chat runtime — itu wewenang Tahap 12+.

## 1. Ringkasan Tahap 11

Tahap 11 menghidupkan halaman papan yang Tahap 10 meninggalkan sebagai placeholder. Worker sekarang menyediakan CRUD list + card + snapshot Kanban + preferensi koleps per user. Frontend memakai `svelte-dnd-action` untuk drag-and-drop list dan card dengan pola optimistic + rollback + refetch-on-conflict. Setiap mutation menulis `activity_logs` + `realtime_outbox` di satu D1 batch dan melalui idempotency helper `mutation_id` sesuai steering.

## 2. Backend List API

Endpoint dan service:

| Metode | Path | Izin | Keterangan |
| --- | --- | --- | --- |
| GET | `/boards/:boardId/lists` | `board.view` | List aktif di papan (opsional `?include_archived=true`). |
| POST | `/boards/:boardId/lists` | `list.create` | Buat list dengan `id` + `mutation_id` dari klien; jika `position` null, auto after-last. |
| PATCH | `/lists/:listId` | `list.update` | Rename list dengan `expected_revision`. |
| PATCH | `/lists/:listId/position` | `list.move` | Reorder posisi list (same board only untuk MVP). |
| POST | `/lists/:listId/archive` | `list.archive` | Soft-archive. |
| POST | `/lists/:listId/restore` | `list.restore` | Pulihkan list yang diarsipkan. |
| DELETE | `/lists/:listId` | `list.delete` | Soft delete. |
| PATCH | `/lists/:listId/preferences` | `list.preference.update_own` | Toggle `is_collapsed` per user. |

Implementasi: `apps/worker/src/kanban/list-service.ts` + `apps/worker/src/routes/lists.ts`. Setiap mutation satu `db.batch([...])`: UPDATE/INSERT list + `buildActivityLogInsert` + `buildRealtimeOutboxInsert`. Pesan error Bahasa Indonesia:

- Rename dengan revisi basi → *"Daftar sudah diperbarui oleh pengguna lain."*
- Move lintas papan → *"Memindahkan daftar ke papan lain belum tersedia."*
- Sukses: *"Daftar berhasil dibuat/diperbarui/dipindahkan/diarsipkan/dipulihkan/dihapus."*

## 3. Backend Card API

Endpoint dan service:

| Metode | Path | Izin | Keterangan |
| --- | --- | --- | --- |
| GET | `/lists/:listId/cards` | `card.view` | Kartu dalam list (urut position ASC). |
| POST | `/lists/:listId/cards` | `card.create` | Buat kartu dengan `id` + `mutation_id` dari klien; default `status=active`. |
| GET | `/cards/:cardId` | `card.view` | Detail kartu. |
| PATCH | `/cards/:cardId` | `card.update` | Ubah title/description/priority/due_at + `expected_revision`. |
| PATCH | `/cards/:cardId/move` | `card.move` | Pindahkan ke list lain di papan yang sama dengan `target_list_id` + `position`. |
| POST | `/cards/:cardId/archive` | `card.archive` | Soft-archive (status='archived'). |
| POST | `/cards/:cardId/restore` | `card.restore` | Pulihkan (status='active'). |
| DELETE | `/cards/:cardId` | `card.delete` | Soft delete (status='deleted'). |

Implementasi: `apps/worker/src/kanban/card-service.ts` + `apps/worker/src/routes/cards.ts`.

Move lintas papan ditolak dengan pesan: *"Memindahkan kartu ke papan lain belum tersedia."*

## 4. Kanban Snapshot Endpoint

`GET /boards/:boardId/kanban` — sekali panggil mengembalikan:

- `board` minimal (`id, workspace_id, name, slug, visibility, archived_at, server_revision`).
- `lists` terurut posisi, tiap list membawa `is_collapsed` (dari `user_list_preferences`), `card_count`, dan array `cards` terurut posisi.

Implementasi di `apps/worker/src/kanban/kanban-service.ts` melakukan tiga query paralel (lists, cards, preferences) dan menggabungkan di memori — menghindari N+1. Endpoint ini dipakai frontend sebagai bootstrap state Kanban sebelum optimistic mutation diterapkan.

## 5. Position Strategy

File: `packages/shared/src/position.ts` + `apps/worker/src/kanban/position-service.ts`.

Tipe: `TEXT NOT NULL` (sesuai schema Tahap 4). Frontend dan Worker sama-sama memakai utility ini.

API publik:

- `getInitialPosition()` — karakter tengah ASCII (default seed).
- `getPositionAfter(prev)` — posisi persis di kanan `prev`.
- `getPositionBefore(next)` — posisi persis di kiri `next`.
- `getPositionBetween(prev | null, next | null)` — sisip di antara.
- `sortByPosition(items)` — stabil, lex ascending.
- `needsPositionRebalance(items)` — true bila ada string ≥ `MAX_POSITION_LENGTH` (64).
- `rebalancePositions(items)` — sebar rata untuk maintenance; bukan hot path.
- `computePositionForIndex(sortedItems, newIndex)` — helper drag-and-drop: hitung posisi untuk slot `newIndex` setelah item lain digeser.

Karakter yang dipakai: ASCII 0x20..0x7E (space..tilde) agar ordering lex JavaScript/SQLite stabil. Batasan: string dapat memanjang pada pattern insert yang ekstrem pada satu titik yang sama; untuk MVP papan tipikal (≤ beberapa ratus kartu per list) ini aman. Rebalance runtime penuh ditunda ke Tahap 16.

## 6. Optimistic UI Strategy

Store: `apps/web/src/lib/stores/kanban-store.ts`.

Pola `withOptimistic`:

1. Snapshot state sebelum mutation (deep clone).
2. Apply patch lokal segera (tidak ada spinner pergerakan).
3. Kirim request API dengan `mutation_id` (UUID v4 dari `createMutationId`).
4. Sukses → merge field dari response (`server_revision`, `position`, `updated_at`) ke item yang dipatch.
5. Error 409 → rollback snapshot + `toastStore.warning("Data sudah diperbarui oleh pengguna lain. Memuat ulang data terbaru.")` + `kanbanStore.refetch()`.
6. Error 403 → rollback + `toastStore.error("Akses ditolak.")` + `permissionStore.load(ctx, { force: true })`.
7. Network error → rollback + *"Koneksi bermasalah. Perubahan dibatalkan."*
8. Error lain → rollback + `err.friendlyMessage` atau fallback *"Gagal menyimpan perubahan. Silakan coba lagi."*

`mutation_id` dihasilkan per-request; untuk mutation yang dikirim ulang otomatis (belum ada di Tahap 11) idempotency helper backend memeriksa `request_hash` dan replay respons sebelumnya.

## 7. Drag-and-Drop Strategy

Library: **`svelte-dnd-action` 0.9.52** (satu-satunya tambahan dependency Tahap 11; tercatat di `.kiro/steering/tech-stack.md` sebagai whitelist Tahap 11).

`KanbanBoard.svelte` membungkus list dengan `dndzone` tipe `"list"`; `KanbanList.svelte` membungkus card dengan `dndzone` tipe `"card"`. Kedua zone:

- `onconsider` memperbarui tampilan sementara (preview).
- `onfinalize` menghitung `newIndex` dan memanggil `kanbanStore.moveListByPosition` atau `kanbanStore.moveCardOptimistic`.
- `dragDisabled` diset ke `!canMoveList` / `!canMoveCard` sehingga user tanpa izin tidak bisa drag (handle dinonaktifkan).

Position baru dihitung dari `getPositionBetween(prev, next)` berdasarkan neighbor di list target.

## 8. Rollback on Failure

Snapshot state disimpan via `cloneSnapshot` sebelum apply optimistic. Saat API menolak, store mengembalikan seluruh snapshot ke kondisi sebelumnya. Toast Bahasa Indonesia menerangkan penyebab. Untuk aksi create (list/card), item optimistic ditandai dengan `id` client-generated; merge response menggantikannya dengan row server utuh (`server_revision`, `slug`, timestamp, dll).

## 9. Conflict Handling 409

Server return 409 saat `expected_revision` basi. Store:

1. Rollback snapshot lokal.
2. Toast warning.
3. Panggil `kanbanStore.refetch()` untuk mengambil snapshot terbaru dari `GET /boards/:id/kanban`.
4. UI otomatis re-render dengan state baru. User bisa mencoba mutation sekali lagi.

Tidak ada auto-retry di Tahap 11; user eksplisit.

## 10. Permission Integration

Frontend memakai `permissionStore.load({ workspaceId, boardId })` di layout papan untuk memuat `effective_permissions`. Tombol-tombol dan handle drag dikunci sesuai hasil:

| UX | Izin |
| --- | --- |
| Tombol *Tambah Daftar* + `AddListComposer` | `list.create` |
| Rename daftar | `list.update` |
| Drag handle list | `list.move` |
| Menu **Arsipkan daftar** | `list.archive` |
| Menu **Hapus daftar** | `list.delete` |
| Toggle koleps daftar | `list.preference.update_own` |
| Tombol *Tambah Kartu* + `AddCardComposer` | `card.create` |
| Modal **Ubah Kartu** | `card.update` |
| Drag handle card | `card.move` |
| Menu **Arsipkan kartu** | `card.archive` |
| Menu **Hapus kartu** | `card.delete` |

Backend tetap final: setiap route tetap memakai `requirePermission(..., context)`. Frontend hiding hanya UX — user yang bypass browser tetap ditolak Worker.

## 11. Activity Log Strategy

Setiap mutation memicu `buildActivityLogInsert` di dalam `db.batch([...])` yang sama. Kategori:

- `list.created / card.created` → `structure_changes`.
- `list.updated / card.updated` → `edits`.
- `list.moved / card.moved` → `movement`.
- `list.archived / card.archived / list.restored / card.restored` → `structure_changes`.
- `list.deleted / card.deleted` → `deletions`.

Deep link:

- List: `/w/{workspace_id}/b/{board_id}`.
- Card: `/w/{workspace_id}/b/{board_id}?card={card_id}`.

Summary Bahasa Indonesia mengikuti glosarium steering (`{actor_name} membuat kartu {card_title}.` dsb).

## 12. Realtime Outbox Strategy

`buildRealtimeOutboxInsert` menulis `realtime_outbox` dengan `entity_type` = `list` atau `card`, `action` = `created|updated|moved|archived|restored|deleted`, dan `payload` membawa board/list/card IDs plus before/after fields relevan. Row berstatus `'pending'` — publisher RTDB akan dibangun pada Tahap 12.

Envelope lengkap (`event_id`, `mutation_id`, `server_revision`, `server_created_at`, `deep_link_uri`) sudah siap dipakai client subscriber nanti.

## 13. Frontend Kanban Components

Folder: `apps/web/src/lib/components/kanban/`.

| Komponen | Fungsi |
| --- | --- |
| `KanbanBoard.svelte` | Dnd zone list + empty state + skeleton + conflict notice. |
| `KanbanList.svelte` | Header (collapse, rename, actions), dnd zone card, add card composer. |
| `KanbanCard.svelte` | Tampilan kartu: title, priority badge, indikator deskripsi, tenggat, actions menu. |
| `AddListComposer.svelte` | Inline form Bahasa Indonesia untuk tambah daftar. |
| `AddCardComposer.svelte` | Inline form tambah kartu (Enter → submit, Esc → tutup). |
| `ListActionsMenu.svelte` | Dropdown Ubah/Arsipkan/Hapus daftar. |
| `CardActionsMenu.svelte` | Dropdown Ubah/Arsipkan/Hapus kartu. |
| `EditCardModal.svelte` | Modal MVP edit kartu (title, description, priority, due_at). |
| `KanbanSkeleton.svelte` | Placeholder saat initial load. |
| `KanbanEmptyState.svelte` | Empty state Bahasa Indonesia. |
| `KanbanConflictNotice.svelte` | Banner error + tombol Muat ulang. |

Semua komponen memakai Tailwind utility (tidak ada library UI tambahan). Prioritas dibaca dalam Bahasa Indonesia (Rendah/Normal/Tinggi/Mendesak).

## 14. Collapsed List Behavior

- Tombol chevron di header KanbanList memanggil `kanbanStore.toggleListCollapsed(listId)`.
- State `is_collapsed` disimpan per user di `user_list_preferences` (schema Tahap 4.1).
- Saat collapsed: card tidak dirender, badge jumlah kartu tetap muncul.
- Preferensi dibaca lagi saat `GET /boards/:id/kanban` dipanggil ulang (conflict refetch / bootstrap).

## 15. API Client Integration

`apps/web/src/lib/api/board-api.ts` kini juga mengekspor fungsi Kanban:

- `getKanban(boardId)`
- `createList / updateList / moveList / archiveList / restoreList / deleteList / updateListPreference / listCardsByList`
- `createCard / getCard / updateCard / moveCard / archiveCard / restoreCard / deleteCard`

DELETE memakai body JSON (konsisten Tahap 7+). Semua mutation mengirim `mutation_id`. Response envelope `{ ok, data }` dari Worker di-unwrap oleh `apiGet/apiPost/...` di `client.ts`; error 401/403 tetap mengikuti flow Tahap 9.

## 16. Error / Toast Bahasa Indonesia

Diekstrak dari `toastStore`:

- Sukses: "Daftar berhasil dibuat.", "Daftar berhasil diperbarui.", "Daftar berhasil diarsipkan.", "Daftar berhasil dihapus.", "Kartu berhasil dibuat.", "Kartu berhasil diperbarui.", "Kartu berhasil dipindahkan.", "Kartu berhasil diarsipkan.", "Kartu berhasil dihapus.".
- Warning: "Data sudah diperbarui oleh pengguna lain. Memuat ulang data terbaru."
- Error: "Akses ditolak.", "Koneksi bermasalah. Perubahan dibatalkan.", "Gagal menyimpan perubahan. Silakan coba lagi.", "Gagal membuat daftar. Silakan coba lagi.", "Gagal memindahkan kartu. Silakan coba lagi.", dst.

ConfirmDialog untuk archive/delete: "Arsipkan daftar ini?", "Hapus daftar ini?", "Arsipkan kartu ini?", "Hapus kartu ini?" dengan tombol **Arsipkan** / **Hapus** / **Batalkan**.

## 17. Tests

Backend:

- `apps/worker/src/kanban/__tests__/position-service.test.ts` — 10 kasus posisi fractional (initial, after, before, between, sort, repeated insert, fallback null, error prev>=next, rebalance, computePositionForIndex).
- `apps/worker/src/kanban/__tests__/kanban-validators.test.ts` — 13 kasus validator list/card (payload valid + penolakan field kosong/enum salah).
- `apps/worker/src/kanban/__tests__/kanban-routes-static.test.ts` — 8 kasus static guard: tidak ada `DELETE FROM lists/cards`, tidak ada string template di `db.prepare`, semua mutation memakai `requirePermission`, pesan sukses Bahasa Indonesia, activity log + outbox + idempotency dipakai.

Total worker: **199 tests pass** (11 baseline + 31 baru). Frontend typecheck + build keduanya bersih tanpa warning.

## 18. Batasan Tahap 11

- Move lintas papan (list/card) belum didukung. Backend mengembalikan 400 dengan pesan jelas.
- Tidak ada Firebase RTDB publisher atau subscriber — Tahap 12.
- Tidak ada offline retry queue; hanya rollback saat error.
- Tidak ada detail kartu lengkap: drawer komentar/attachment/assignee belum dibangun.
- Tidak ada upload lampiran / media capture / kamera / Telegram / chat runtime.
- Pesan optimistic "Gagal menyimpan perubahan. Periksa koneksi Anda." vs "Koneksi bermasalah. Perubahan dibatalkan." ditangani seragam lewat `ApiClientError.code === 'NETWORK_ERROR'`.
- Position string dapat memanjang pada edge-case drag yang ekstrem di satu titik; maintenance `rebalancePositions` disediakan namun belum otomatis dijalankan (akan dievaluasi Tahap 16).
- Adapter SvelteKit masih `adapter-auto`.

## 19. Kesiapan Tahap 12

Tahap 12 akan membangun publisher `realtime_outbox` ke Firebase RTDB dan subscriber frontend. Fondasi sudah siap:

- Envelope outbox (schema_version=1, event_id, mutation_id, server_revision, deep_link_uri) sudah ditulis di setiap mutation.
- `mutation_id` konsisten dari frontend memastikan subscriber bisa meng-ignore event dari optimistic mutation sendiri.
- Permission store siap di-refresh ketika event membership/permission masuk.

Yang akan dikerjakan Tahap 12:

- Worker publisher (inline atau Durable Object) membaca row `pending`, menulis ke RTDB, update status `published`.
- Service account RTDB (disimpan sebagai Cloudflare Secret).
- Frontend subscribe per board + apply event ke `kanbanStore` dengan dedupe via `event_id` + ignore `mutation_id` sendiri.
- Conflict resolution via `server_revision`.
- Indeks RTDB `/memberIndex` + `/boardAccessIndex` untuk security rules.

## 20. Validasi yang Dijalankan

- `npm run typecheck:web` → 0 errors, 0 warnings.
- `npm run typecheck:worker` → 0 errors.
- `npm run build:web` → Vite build sukses.
- `npm run build:worker` → dry-run bundle ~355 KiB / gz ~60 KiB.
- `npm run test:worker` → 199/199 tests pass.
- Secret sweep bersih (placeholder `FIREBASE_PRIVATE_KEY=...BEGIN` hanya di `.env.example`).
- User-facing English sweep bersih di Kanban UI.
