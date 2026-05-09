---
inclusion: always
---

# Steering: Realtime Event Envelope

## Aturan Fundamental

1. **Firebase RTDB hanya untuk event signaling.** Bukan database utama, bukan cache, bukan state store.
2. **Dilarang mengirim "refetch ping" kosong.** Setiap event wajib membawa payload lengkap yang bisa langsung dipakai frontend untuk patch state.
3. **D1 selalu source of truth.** Frontend boleh patch optimistic dari envelope, tapi jika terjadi konflik atau field kurang, wajib reconcile via fetch ke Worker.
4. **Write ke RTDB hanya dari Worker** via service account. Frontend subscribe saja.
5. **At-least-once delivery, idempotent via `event_id`.** Client harus tahan menerima event duplikat.
6. **Outbox pattern wajib.** Mutation + activity log + outbox insert dalam satu transaksi D1; publisher kirim ke RTDB setelahnya.

## Struktur Event Envelope

Setiap event di RTDB mengikuti struktur ini persis:

```json
{
  "event_id": "uuid",
  "mutation_id": "uuid",
  "workspace_id": "uuid",
  "board_id": "uuid | null",
  "entity_type": "workspace | board | list | card | comment | attachment | member | permission",
  "entity_id": "uuid",
  "action": "created | updated | moved | archived | restored | deleted | commented | permission_changed",
  "payload": {},
  "before": {},
  "after": {},
  "actor_id": "uuid",
  "actor_name": "string",
  "server_revision": 1,
  "server_created_at": "2026-05-09T12:00:00.000Z",
  "deep_link_uri": "/w/.../b/.../?focus=card:..."
}
```

### Field Reference

| Field | Tipe | Deskripsi |
| --- | --- | --- |
| `event_id` | UUID | Unique per event. Client dedupe pakai ini. |
| `mutation_id` | UUID | UUID dari frontend saat mutation. Client ignore event dengan mutation_id yang dia buat sendiri. |
| `workspace_id` | UUID | Untuk routing subscribe. |
| `board_id` | UUID \| null | Null untuk event workspace-level (member added, settings changed). |
| `entity_type` | string enum | Tipe resource. |
| `entity_id` | UUID | ID resource. |
| `action` | string enum | Verb aksi. |
| `payload` | object | Data tambahan yang tidak muat di before/after (misal `{new_position: "a3", from_list_id: "...", to_list_id: "..."}`). |
| `before` | object | Snapshot kolom relevan sebelum mutation. Kosong untuk create. |
| `after` | object | Snapshot kolom relevan sesudah mutation. Kosong untuk delete. |
| `actor_id` | UUID | user_id pelaku. |
| `actor_name` | string | Nama display saat event. Snapshot, tidak dijoin. |
| `server_revision` | integer | Revision entity setelah mutation. |
| `server_created_at` | ISO 8601 | Waktu Worker menulis event (ISO string). |
| `deep_link_uri` | string | URI relatif untuk navigasi UI. |

### Contoh Payload per Action

**`card.moved`**:
```json
{
  "event_id": "...",
  "mutation_id": "...",
  "workspace_id": "...",
  "board_id": "...",
  "entity_type": "card",
  "entity_id": "card-123",
  "action": "moved",
  "payload": {
    "from_list_id": "list-A",
    "to_list_id": "list-B",
    "new_position": "a3"
  },
  "before": { "list_id": "list-A", "position": "a1" },
  "after":  { "list_id": "list-B", "position": "a3" },
  "actor_id": "u-1",
  "actor_name": "Andi",
  "server_revision": 42,
  "server_created_at": "2026-05-09T12:00:00.000Z",
  "deep_link_uri": "/w/w1/b/b1?focus=card:card-123"
}
```

**`card.created`**:
```json
{
  "action": "created",
  "entity_type": "card",
  "entity_id": "card-123",
  "payload": { "list_id": "list-A" },
  "before": {},
  "after": {
    "id": "card-123",
    "title": "Desain landing",
    "list_id": "list-A",
    "position": "a2",
    "created_at": 1715250000000
  },
  "server_revision": 1,
  "..."
}
```

**`permission_changed`**:
```json
{
  "action": "permission_changed",
  "entity_type": "permission",
  "entity_id": "override-id",
  "payload": {
    "target_user_id": "u-9",
    "permission": "card.edit",
    "override_action": "deny"
  },
  "before": { "action": "allow" },
  "after":  { "action": "deny" },
  "..."
}
```

## RTDB Path Convention

```
/events/{workspace_id}/{board_id}/{event_id}    ← board-scoped events
/events/{workspace_id}/_workspace/{event_id}    ← workspace-scoped events (board_id null)
/events/_system/{event_id}                       ← system events (backup, purge)
```

- Frontend subscribe per board saat user buka board → unsubscribe saat keluar.
- Frontend juga subscribe workspace path saat user login (untuk notifikasi member changes).
- Event lama (> 24 jam) dibersihkan oleh cron.

## RTDB Security Rules (Draft untuk Tahap 12)

```
{
  "rules": {
    "events": {
      "$workspace": {
        "$board": {
          ".read": "auth != null && root.child('memberIndex').child($workspace).child(auth.uid).exists() && (($board == '_workspace') || root.child('boardAccessIndex').child($board).child(auth.uid).exists())",
          ".write": false
        }
      }
    }
  }
}
```

- Write **selalu** false dari client side. Worker pakai service account dengan database admin privilege.
- Read dibatasi oleh index yang juga dikelola Worker (`/memberIndex`, `/boardAccessIndex`). Index ini di-sync saat membership berubah.

## Outbox Pattern

Tabel `realtime_outbox` (draft):

```sql
CREATE TABLE realtime_outbox (
  id TEXT NOT NULL PRIMARY KEY,        -- sama dengan event_id
  workspace_id TEXT NOT NULL,
  board_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  envelope_json TEXT NOT NULL,         -- full envelope ready to publish
  status TEXT NOT NULL DEFAULT 'pending', -- pending | publishing | published | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  published_at INTEGER
);

CREATE INDEX idx_outbox_status_created ON realtime_outbox(status, created_at);
```

Flow:

```
1. Mutation handler: db.batch([mutation, activity_log, outbox_insert]).
2. Commit batch.
3. Inline atau via Durable Object: publish ke RTDB.
   - Sukses → UPDATE outbox SET status='published', published_at=?.
   - Gagal → UPDATE outbox SET status='failed', attempts=attempts+1, last_error=?.
4. Retry job (cron atau trigger) memproses 'failed' dan 'pending' yang tertunda.
5. Purge cron hapus 'published' > 7 hari.
```

## Aturan Client Apply Event

Untuk setiap event yang masuk ke subscriber frontend:

```
1. Dedupe via event_id (simpan Set<event_id> yang sudah di-apply).
2. Jika mutation_id ada di localPendingMutations → ignore (own optimistic).
3. Jika event.server_revision <= localState.revision → ignore (stale).
4. Apply ke Svelte store:
   a. Jika entity belum ada di store dan action == 'created' → add.
   b. Jika entity ada dan action == 'updated'|'moved' → merge 'after' ke entity.
   c. Jika action == 'deleted' → remove dari store.
   d. Jika action == 'archived' → pindah ke arsip bucket.
5. Jika apply gagal (payload tidak cukup) → fetch ulang dari Worker sebagai reconcile.
```

## Aturan Ignore Own Optimistic Mutation

Ketika frontend mengirim mutation:
1. Simpan `mutation_id` ke `localPendingMutations` Set.
2. Terima response dari Worker → hapus dari Set (setelah confirm state).
3. Event RTDB dengan `mutation_id` yang sama → ignore.

Edge case: event RTDB datang **sebelum** response HTTP. Jika terjadi:
- Event sudah menunjukkan state final → frontend boleh confirm state optimistic ke state dari event.
- HTTP response yang datang kemudian hanya dipakai untuk detail extra (misal server_revision).

## Ordering & Konflik

- RTDB tidak menjamin urutan global absolut.
- Gunakan `server_revision` per entity untuk ordering lokal.
- Jika dua event untuk entity yang sama datang out-of-order:
  - Apply yang `server_revision` lebih tinggi.
  - Yang lebih rendah diabaikan.
- Jika `server_revision` sama tapi action berbeda (seharusnya tidak terjadi) → log warning, fetch reconcile.

## Batasan Ukuran

- Envelope max 32 KB (JSON stringified).
- Jika payload terlalu besar (misal kartu dengan deskripsi panjang), `after` hanya menyertakan **kolom yang berubah** + `id`. Frontend yang perlu detail lengkap refetch.
- Attachment envelope: jangan taruh data file, hanya metadata (url, size, mime).

## Aturan Pengembangan

1. **Jangan pakai RTDB sebagai query interface.** Jangan `orderByChild`, `equalTo` untuk filter data aplikasi. RTDB hanya pub/sub.
2. **Jangan simpan state aplikasi di RTDB.** Tidak ada "daftar user yang sedang online", "daftar card", dsb di RTDB. Itu di D1.
3. **Jangan bypass outbox** meski terlihat simpler. Outbox memberi guarantee.
4. **Jangan kirim event dari frontend.** Hanya Worker.
5. **Schema versioning**: tambahkan `"schema_version": 1` jika struktur envelope berubah. Client lama fallback ke refetch jika tidak kenal versi.
