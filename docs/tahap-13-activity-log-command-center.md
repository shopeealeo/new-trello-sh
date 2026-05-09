# Tahap 13 — Activity Log, Pusat Perintah, dan Komentar Dasar

> Status: ✅ Selesai.
>
> Tahap ini mengaktifkan tiga kapabilitas user-facing yang bergantung pada
> fondasi Tahap 4–12: (1) UI Riwayat Aktivitas yang membaca `activity_logs`
> langsung dari D1, (2) Pusat Perintah global (Cmd+K / Ctrl+K) untuk navigasi
> lintas ruang kerja, dan (3) komentar kartu teks-dasar yang ikut memproduksi
> activity log + envelope realtime lewat pola outbox yang sama. Tidak ada
> perubahan schema D1 di tahap ini; semua kolom yang dipakai (termasuk
> `activity_logs.category`, `activity_logs.visibility_scope`, `comments.*`)
> sudah tersedia dari migrasi Tahap 4 dan Tahap 4.1.

---

## 1. Ringkasan Tahap 13

- Tidak ada migrasi schema baru. Tahap ini sepenuhnya memakai tabel yang sudah
  ada: `activity_logs`, `comments`, `workspaces`, `boards`, `lists`, `cards`,
  `workspace_members`, `board_members`, `users`, dan `realtime_outbox`.
- Worker menerima endpoint read-only untuk Activity Log (workspace / board /
  card) dan Pusat Perintah, plus endpoint mutasi komentar kartu. Setiap
  mutasi komentar tetap menempel ke tiga aturan Tahap 7–11: `requirePermission`,
  `activity_logs` + `realtime_outbox` dalam satu `db.batch([...])`, dan
  idempotency per `mutation_id`.
- Frontend SvelteKit memperoleh timeline aktivitas (ruang kerja + papan),
  Pusat Perintah yang terpasang global di `/app`, dan panel komentar kartu
  yang muncul saat `?card=<id>` aktif di URL papan.
- Total 263 unit tests Worker pass (33 test baru). Typecheck Web dan Worker
  bersih, Vite build sukses, `wrangler deploy --dry-run` sukses.

## 2. Activity Log API

Worker mengekspos tiga endpoint yang semuanya read-only, hanya `GET`, dan
dilindungi `requireFirebaseAuth` + `requirePermission`:

- `GET /workspaces/:workspaceId/activity` → permission `workspace.view`.
- `GET /boards/:boardId/activity` → permission `board.view`.
- `GET /cards/:cardId/activity` → permission `card.view`. Worker memuat
  `board_id` dari kartu untuk menurunkan konteks papan lalu membatasi query
  ke entity `card` pada kartu tersebut + semua entity `comment` yang
  card_id-nya cocok.

Query string yang diterima:

| Parameter | Tipe | Catatan |
| --- | --- | --- |
| `category` | string | Salah satu `ActivityCategory` (`comments`, `deletions`, `edits`, `structure_changes`, `movement`, `attachments`, `invitations`, `permissions`, `backups`, `purges`, `system`, `security`). |
| `entity_type` | string | Filter tipe entitas (`card`, `list`, `comment`, `board`, `workspace`, …). |
| `entity_id` | uuid | Filter ke entity tertentu. |
| `actor_id` | uuid | Filter aktor. |
| `q` | string | Teks pencarian pada kolom `summary`. |
| `from`, `to` | unix millis | Rentang `created_at`. |
| `limit` | int | Default 30, maksimum 100. |
| `cursor` | string | Token pagination base64 `${created_at}:${id}`. |

Validator `validateActivityQuery` di `packages/shared` memotong nilai tidak
valid sebelum menyentuh Worker. SQL membaca dari `activity_logs` + `LEFT JOIN
users` untuk menambahkan `actor_display_name` dan `actor_photo_url`. Sorting
selalu `ORDER BY created_at DESC, id DESC`.

## 3. Activity visibility rules

`activity-visibility-service.ts` menurunkan `ActivityViewerContext` dari peran
ruang kerja + peran papan + flag `workspace.view_audit_log`. Dua fungsi murni
memproduksi filter yang diikatkan ke query:

- `allowedVisibilityScopes(ctx)` → array `activity_logs.visibility_scope` yang
  boleh dibaca. External client hanya dapat `external_visible`. Limited guest
  menambah `board_members` (namun bukan `workspace_members`). Owner/admin
  ruang kerja menambah `internal`; auditor (`workspace.view_audit_log`)
  menambah `system_only`.
- `allowedCategories(ctx)` → array `category`. External client kehilangan
  `deletions` dan `structure_changes`. Auditor tambahan `backups`, `purges`,
  `system`, `security`. Non-auditor tetap melihat `invitations`.

`shouldExposeSnapshotJson` dipakai oleh `toActivityLogItem` untuk
menghilangkan `before_json` / `after_json` pada user non-auditor ketika
aksi bersifat sensitif (perubahan peran, izin, komentar yang sudah dihapus).

## 4. Activity filters

`activity-query-service.ts` menyusun klausa WHERE dengan placeholder `?`
hanya. Semua nilai user-provided (kategori, query string `q`, range tanggal,
cursor) diikat lewat `.bind(...)`. Query `q` memakai `LIKE ? ESCAPE '\\'`
dengan `%`, `_`, dan `\` di-escape sebelum dibungkus `%...%`. Cursor
menggunakan base64 dari `${created_at}:${id}` sehingga klien tidak perlu
memahami format internal. Ketika hasil melebihi `limit`, satu baris ekstra
diambil dan di-pop untuk menghasilkan `next_cursor`.

## 5. Activity UI timeline

Di SvelteKit, `apps/web/src/lib/stores/activity-store.ts` menyimpan entri per
scope (`workspace:{id}`, `board:{id}`, `card:{id}`) dengan pola `load` +
`loadMore` + `refresh`. Komponen utamanya:

- `ActivityTimeline.svelte` memuat timeline berdasarkan scope, menampilkan
  filter, menangani `loadMore`, dan melakukan grouping berdasarkan hari
  (`Hari ini`, `Kemarin`, `d MMM yyyy`).
- `ActivityItem.svelte` menggambar ikon + ringkasan + nama aktor + tombol
  **Buka** yang memanggil `goto(item.deep_link_uri)` bila valid.
- `ActivityFilters.svelte` merender dropdown kategori, tipe entity, input
  pencarian, dan input tanggal.
- `ActivityEmptyState.svelte` menampilkan pesan Bahasa Indonesia saat
  timeline kosong.
- `ActivitySkeleton.svelte` menjaga keruntutan layout saat fetch pertama.

Tab "Riwayat Aktivitas" ditambahkan di halaman papan (`/app/workspaces/[workspaceId]/boards/[boardId]`)
dan halaman ruang kerja (`/app/workspaces/[workspaceId]`). Keduanya memakai
komponen yang sama; perbedaannya pada scope yang dikirim ke store.

## 6. Deep link handling

`apps/web/src/lib/utils/deep-link.ts` mengekspor `sanitizeDeepLink(raw)` yang
hanya memperbolehkan path relatif (`/app/...` atau `/`). URL absolut,
protokol `javascript:`, `data:`, `file:`, dan path mencurigakan (`..`, `\`,
karakter kontrol) di-normalisasi menjadi `null`. Worker melakukan sanitasi
paralel di `activity-format-service.ts` sebelum memancarkan `deep_link_uri`
ke klien.

Halaman papan mendengarkan parameter URL `?card=<id>`:

- `focusedCardId` = nilai parameter saat ini.
- `focusedCard` = kartu dalam `kanbanStore` yang id-nya cocok.
- Saat keduanya tersedia, halaman me-render `EditCardModal` dan
  `CardCommentsPanel` di sebelahnya. Menutup modal akan menghapus parameter
  sehingga URL bisa dibagikan ulang.

Navigasi dari `ActivityItem` maupun `CommandCenter` memanfaatkan mekanisme
ini: cukup kirim `/app/.../boards/<board>?card=<card>` dan UI akan fokus
pada kartu yang benar.

## 7. Pusat Perintah API

`GET /command-center/search` menerima `q`, `workspace_id`, `board_id`, dan
`limit`. Endpoint memuat `getVisibleWorkspaces` + `getVisibleBoards` dari
Tahap 5 untuk membentuk whitelist ID yang boleh dipakai dalam SQL. Hasil
dibentuk menjadi grup:

- **Ruang Kerja** — memfilter daftar yang terlihat berdasarkan substring.
- **Papan** — substring match di `boards.name`, opsional dibatasi
  `workspace_id`.
- **Daftar** — SQL `lists.name LIKE ?` dengan `board_id IN (?,?,…)`.
- **Kartu** — SQL `cards.title LIKE ?` dengan `board_id IN (?,?,…)`.
  Setiap kartu membawa `deep_link_uri` `/app/.../boards/<board>?card=<id>`.
- **Anggota** — `JOIN users u ON u.id = workspace_members.user_id`, match
  pada `u.email` atau `u.display_name`, dibatasi workspace yang dilihat.
- **Aksi Cepat** — navigasi read-only: Buka Beranda, Buka Ruang Kerja Aktif.

Semua query memakai prepared statement dan helper `escapeLike` untuk `%`,
`_`, `\`. Hasil adalah `CommandSearchResponse { groups: [...] }` yang siap
dirender frontend.

## 8. Pusat Perintah UI

`apps/web/src/lib/stores/command-store.ts` adalah Svelte store yang
mengatur: `isOpen`, `query`, `results`, `selectedIndex`, `context`
(workspaceId + boardId terdekat), dan `loading`. Pencarian di-debounce 150 ms
agar ringan saat mengetik.

Komponen utama:

- `CommandCenter.svelte` — dialog full-screen dengan backdrop. Mendengar
  `keydown` global untuk kombinasi `Ctrl+K` / `⌘K` / `Meta+K`. Saat fokus,
  menangkap `Arrow Up/Down` untuk memindahkan selection (melalui
  `commandStore.moveSelection`) dan `Enter` untuk menavigasi ke item aktif.
- `CommandSearchInput.svelte` — input pencarian dengan placeholder
  Bahasa Indonesia.
- `CommandResultGroup.svelte` + `CommandResultItem.svelte` — render grup
  `Ruang Kerja`, `Papan`, dll. Setiap item memiliki ikon dari `ActivityIcon`
  atau varian khusus Pusat Perintah.
- `CommandEmptyState.svelte` muncul ketika query kosong atau tanpa hasil.
- `CommandShortcutHint.svelte` memperlihatkan hint `⌘K` / `Ctrl+K` di tombol
  Topbar.

Tombol pemicu ditanam di `Topbar.svelte` (desktop dengan label teks + badge
shortcut, mobile sebagai tombol ikon). `/app/+layout.svelte` memasang
`<CommandCenter />` global, sehingga state tetap hidup lintas route tanpa
re-init.

## 9. Command search permission model

Semua pencarian tunduk pada permission yang sama dengan navigasi biasa:

- `getVisibleWorkspaces` mengembalikan ruang kerja dimana user memiliki
  `workspace_members.status = 'active'`.
- `getVisibleBoards` menerapkan aturan "assigned_boards_only vs full_workspace"
  Tahap 5/6. Limited guest hanya melihat papan di `board_members`.
- Pencarian daftar/kartu dibatasi `board_id IN (...)` dari whitelist tersebut.
- Pencarian anggota dibatasi ke workspace yang juga di-whitelist.

Akun Master tidak mendapat shortcut "lihat semua workspace" dari Pusat
Perintah. Ia tetap harus menjadi anggota workspace untuk memunculkan entri —
sesuai dengan aturan di `.kiro/steering/permissions.md`.

## 10. Safe quick actions

Tahap 13 membatasi aksi cepat pada navigasi read-only. Item `Buka Beranda`
dan `Buka Ruang Kerja Aktif` hanya memproduksi `deep_link_uri` relatif; tidak
ada endpoint mutasi yang dipanggil dari Pusat Perintah. Rencana aksi mutatif
(buat papan, kirim undangan) disiapkan sebagai roadmap untuk tahap kemudian
karena membutuhkan guard tambahan (konfirmasi, permission check inline,
surface error) yang lebih cocok dengan alur modal eksisting di Tahap 10.

## 11. Komentar dasar API

Endpoint komentar baru di Worker:

- `GET /cards/:cardId/comments` → memuat komentar yang tidak terhapus
  berdasarkan `visibility_scope` yang diizinkan viewer. Mengembalikan
  `{ comments, can_moderate, can_comment }` supaya UI tahu kapan harus
  menyembunyikan form input atau menampilkan menu moderasi.
- `POST /cards/:cardId/comments` → permission `comment.create`, body
  berisi `mutation_id`, `id`, `body`, `visibility_scope`. Worker menjalankan
  `beginIdempotentMutation` sebelum menulis `d1.batch(insert comment,
  activity_logs insert, realtime_outbox insert)`.
- `PATCH /comments/:commentId` → update body / visibility. Owner butuh
  `comment.update_own`; non-owner wajib `comment.moderate`. Konflik revisi
  memicu 409 dengan pesan Bahasa Indonesia.
- `DELETE /comments/:commentId` → soft delete (set `deleted_at`, `deleted_by`).
  Owner perlu `comment.delete_own`, atau `comment.moderate` untuk moderator.

Semua mutasi mengirim `actor_name` berasal dari `firebaseUser.displayName`
supaya snapshot aktor di `activity_logs` tahan terhadap perubahan display
name pengguna.

## 12. Komentar dasar UI

Komponen di `apps/web/src/lib/components/comments/`:

- `CardCommentsPanel.svelte` — bungkus panel, memanggil `commentStore.load`
  saat `cardId` berubah, merender daftar + composer.
- `CommentComposer.svelte` — textarea dengan hint "Ctrl/Cmd+Enter untuk
  kirim", validasi panjang `COMMENT_BODY_MAX = 5000`, visibility selector
  bila `can_moderate` bernilai true.
- `CommentItem.svelte` — menampilkan aktor + isi + waktu relatif, mendukung
  inline edit (tekan "Ubah"), menampilkan badge "Hanya tim internal",
  "Terlihat klien", "Anggota papan".
- `CommentActionsMenu.svelte` — menu tindakan: Ubah, Hapus, dengan konfirmasi
  `ConfirmDialog` yang memakai frasa Bahasa Indonesia.

Panel muncul di halaman papan ketika `?card=<id>` aktif, berdampingan dengan
`EditCardModal`. Ketika kartu ditutup, state per kartu tetap tersimpan di
store untuk mempercepat pembukaan ulang.

## 13. Activity log untuk komentar

Setiap event komentar menulis baris `activity_logs` dengan
`entity_type = 'comment'`, `category` yang sesuai (`comments` untuk
create/update, `deletions` untuk delete), dan `summary` Bahasa Indonesia
menyebut nama kartu. `metadata_json` menyimpan `card_id` dan `visibility_scope`
untuk dipakai renderer. `visibility_scope` baris aktivitas mengikuti scope
komentar (`external_visible` kalau komentar external-visible, selain itu
`board_members`). Dengan ini timeline kartu menampilkan jejak komentar persis
seperti mutasi kartu lain.

## 14. Realtime comment event integration

`comment-service.ts` memasukkan envelope ke `realtime_outbox` dengan
`entity_type = 'comment'` dan aksi `commented` / `updated` / `deleted`.
Pada frontend, `realtime-store.ts` meneruskan event bertipe `comment` ke
`commentStore.applyRealtimeCommentEvent(event)` yang menambahkan / mengganti /
menghapus komentar di cache per-kartu berdasarkan `server_revision`.
Tambahannya, `activityStore.refresh` dipanggil untuk scope yang relevan
sehingga timeline tetap segar ketika user lain berkomentar.

Seperti Tahap 12, event dengan `mutation_id` yang sama dengan mutasi lokal
yang sedang berjalan akan diabaikan untuk menghindari double-apply.

## 15. Catatan RTDB hardening Tahap 16

Draft aturan `docs/firebase-rtdb-rules-draft.json` belum diperketat. Tahap
13 mengandalkan aturan baseline Tahap 12: read bersyarat `auth != null` dan
write hanya oleh service account. Hardening (index membership, expirasi
event, pemisahan jalur per-workspace/per-user) tetap ditargetkan Tahap 16.
Sebagai mitigasi sementara, envelope komentar tidak pernah membawa isi
komentar lengkap — hanya `body_preview` 200 karakter.

## 16. Catatan publisher cron Tahap 15

Publisher inline (Tahap 12) masih menjadi satu-satunya jalur publish. Tahap
15 akan memperkenalkan cron retry untuk outbox yang `failed` atau
`pending`, serta pembersihan entri `published > 7 hari`. Tidak ada perubahan
kontrak pada Tahap 13; publisher menerima event komentar tanpa modifikasi
karena semua field wajib sudah tersedia (envelope schema_version=1).

## 17. Batasan Tahap 13

- Tidak membangun upload lampiran (Tahap 14).
- Tidak mengeksekusi aksi mutatif dari Pusat Perintah.
- Tidak mengaktifkan RTDB rules finalized (Tahap 16).
- Tidak membangun notifikasi email / Telegram untuk komentar baru.
- Tidak menambah analytic dashboard untuk activity log.
- Komentar hanya teks; media / reaksi / thread disiapkan di tahap berikut.
- Tidak ada perubahan schema D1; semua kolom yang dipakai sudah ada sejak
  Tahap 4 / 4.1.

## 18. Tests

Unit test Worker bertambah 33 kasus:

- `packages/shared/src/validators/activity.ts` + `comment.ts` + `command.ts`
  diuji lewat `apps/worker/src/comments/__tests__/comment-validators.test.ts`
  (11 kasus) dan static route tests.
- `apps/worker/src/activity/__tests__/activity-visibility.test.ts`
  (6 kasus) mengunci aturan scope/kategori untuk external client, limited
  guest, anggota biasa, admin, auditor.
- `apps/worker/src/activity/__tests__/activity-query-service.test.ts`
  (3 kasus) memakai fake D1 yang merekam SQL untuk memastikan klausa
  visibility, filter `q`, dan cursor pagination tersusun benar.
- `apps/worker/src/activity/__tests__/activity-routes-static.test.ts`
  (4 kasus) memverifikasi path mount + middleware urutan.
- `apps/worker/src/comments/__tests__/comment-routes-static.test.ts`
  (7 kasus) memastikan body parsing + permission check terdaftar dan
  `DELETE` menerima JSON body.
- `apps/worker/src/command/__tests__/command-routes-static.test.ts`
  (5 kasus) menguji binding parameter dan sanitasi `escapeLike`.

Jalankan: `npm run test:worker` → **263 tests pass**.

## 19. Kesiapan Tahap 14

Tahap 14 (Media Upload ImgBB + ImageKit Fallback) akan memakai endpoint
attachment baru dan menulis entry `activity_logs` dengan
`category = 'attachments'`. Integrasi ke UI kartu dapat memanfaatkan layout
`?card=<id>` yang sudah diperkenalkan di Tahap 13: panel komentar dan panel
lampiran akan berbagi slot kanan di `EditCardModal`. Command Center juga
dapat ditambah grup baru untuk lampiran bila diperlukan — tanpa perubahan
kontrak API yang ada.
