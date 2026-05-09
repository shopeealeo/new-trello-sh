---
inclusion: always
---

# Steering: Optimistic UI

## Prinsip

1. **Interaksi cepat wajib optimistic.** Tidak ada spinner untuk drag-and-drop, move, create card, reorder list.
2. **UUID dibuat di frontend.** Setiap create dan setiap mutation punya UUID client-side yang konsisten.
3. **State frontend leading, server confirming.** Frontend update dulu, server verifikasi belakangan.
4. **Rollback on failure.** Jika Worker tolak, frontend mundurkan state ke kondisi sebelum mutation.
5. **Reconcile on conflict.** Jika version mismatch, frontend refetch resource dan tawarkan pilihan ke user bila konfliknya destructive.
6. **Jangan refetch berlebihan.** Data sudah di store; event envelope + optimistic patch cukup.

## Konvensi UUID & Mutation ID

- **`entity_id`**: UUID v4 untuk entity baru (card, list, board, comment, attachment). Digenerate oleh frontend dengan `crypto.randomUUID()`.
- **`mutation_id`**: UUID v4 **unik per mutation**. Dipakai untuk:
  - Idempotency di Worker (retry aman).
  - Dedupe event realtime (ignore own).
  - Tracking di activity_logs.
- **Satu interaksi user = satu `mutation_id`.** Kalau user drag card 3 kali, ada 3 mutation_id berbeda.

## Pattern Store Svelte (Template)

```ts
// apps/web/src/lib/stores/boardStore.ts (draft)
import { writable } from 'svelte/store';

type MutationStatus = 'pending' | 'confirmed' | 'failed';

interface CardWithStatus {
  id: string;
  title: string;
  list_id: string;
  position: string;
  server_revision: number;
  _optimistic?: {
    mutation_id: string;
    status: MutationStatus;
    previous?: Partial<CardWithStatus>;  // untuk rollback
  };
}

function createBoardStore() {
  const { subscribe, update, set } = writable<{ cards: Map<string, CardWithStatus> }>({ cards: new Map() });

  return {
    subscribe,
    set,

    moveCard: async (cardId: string, toListId: string, newPosition: string, expectedRevision: number) => {
      const mutationId = crypto.randomUUID();

      // 1. Snapshot state sebelumnya untuk rollback
      let previous: Partial<CardWithStatus> | undefined;
      update((s) => {
        const card = s.cards.get(cardId);
        if (!card) return s;
        previous = { list_id: card.list_id, position: card.position };
        s.cards.set(cardId, {
          ...card,
          list_id: toListId,
          position: newPosition,
          _optimistic: { mutation_id: mutationId, status: 'pending', previous },
        });
        return s;
      });

      // 2. Register pending mutation untuk dedupe realtime
      registerPendingMutation(mutationId);

      // 3. Panggil API
      try {
        const res = await api.moveCard({
          mutation_id: mutationId,
          card_id: cardId,
          to_list_id: toListId,
          new_position: newPosition,
          expected_revision: expectedRevision,
        });

        // 4. Konfirmasi
        update((s) => {
          const card = s.cards.get(cardId);
          if (card) {
            s.cards.set(cardId, { ...card, server_revision: res.server_revision, _optimistic: undefined });
          }
          return s;
        });
      } catch (err) {
        // 5. Rollback
        update((s) => {
          const card = s.cards.get(cardId);
          if (card && previous) {
            s.cards.set(cardId, { ...card, ...previous, _optimistic: undefined });
          }
          return s;
        });
        toastError(translateError(err));  // pesan Bahasa Indonesia
      } finally {
        unregisterPendingMutation(mutationId);
      }
    },
  };
}
```

## Aturan per Aksi

### Drag-and-drop card (list berpindah)
- **Optimistic**: wajib.
- **Spinner**: tidak ada.
- **Rollback**: wajib.
- **Conflict handling**: jika server 409 (version mismatch), refetch board dan re-apply drag user secara otomatis bila posisi target masih valid. Jika posisi target sudah diisi, tampilkan toast: *"Posisi kartu sudah berubah, silakan coba lagi."*

### Reorder card (dalam list yang sama)
- **Optimistic**: wajib.
- Sama dengan drag antar-list, tanpa perubahan `list_id`.

### Reorder list
- **Optimistic**: wajib.
- Update `position` list, rollback on failure.

### Create card
- **Optimistic**: wajib.
- Frontend generate `card.id`, insert ke store dengan `status='pending'`.
- Saat API sukses, `_optimistic` cleared.
- Saat gagal, card dihapus dari store, tampilkan toast: *"Gagal membuat kartu. Silakan coba lagi."*
- Jika field di frontend sudah mulai diedit saat confirm datang, merge: field yang di-edit user menang.

### Update card (title, description inline edit)
- **Optimistic**: wajib.
- Simpan previous value untuk rollback.
- Debounce autosave (500ms) agar tidak spam request.

### Archive / Delete card
- **Optimistic**: wajib untuk archive.
- **Delete**: optimistic tapi tampilkan undo toast selama 5 detik. Jika user klik undo, batalkan request (jika belum dikirim) atau kirim restore mutation.

### Comment
- **Optimistic**: ya; tampilkan comment langsung dengan opacity lebih rendah sampai confirm.
- **Rollback**: hapus dari list, tampilkan pesan error.

### Upload attachment
- **Optimistic**: tampilkan placeholder dengan progress bar.
- File upload tidak instan, jadi tunggu response server.
- Jika gagal → placeholder dihapus, toast error.

## Conflict Handling

Worker akan return **`409 Conflict`** jika:
- `expected_revision` tidak cocok dengan `current server_revision`.
- Target position sudah diisi dan tidak bisa re-insert.

Frontend harus:

```
1. Refetch resource dari Worker (fresh state).
2. Bandingkan dengan local state:
   - Jika local masih valid (tidak konflik secara semantik) → retry mutation dengan expected_revision baru.
   - Jika konflik semantik (misal card sudah dihapus) → tampilkan pesan + discard local state.
3. Log ke console untuk debug.
```

## Offline Retry Queue

Untuk mendukung PWA offline:

```
1. Saat mutation dikirim, simpan juga ke IndexedDB outbox client.
   Struktur: { mutation_id, endpoint, payload, created_at, retries }
2. Jika network error (bukan 4xx/5xx response), tandai sebagai 'queued'.
3. Listener 'online' event → flush queue satu per satu.
4. Setiap retry tetap gunakan mutation_id yang sama → idempotent di server.
5. Kalau server return 2xx tapi client tidak sempat baca (e.g. ditutup), retry tidak menimbulkan duplicate karena mutation_id checked di server.
```

Aturan server:
- Worker cek apakah `mutation_id` sudah pernah diproses (dari `activity_logs` atau tabel `processed_mutations` ringan).
- Jika ya → return hasil sebelumnya (idempotent). Jangan re-apply.

## Dedupe Realtime Event

```
localPendingMutations: Set<mutation_id>

Saat kirim mutation:
  localPendingMutations.add(mutation_id)

Saat response sukses diterima:
  // Biarkan di set sebentar untuk jaga-jaga event datang lebih lambat dari response
  setTimeout(() => localPendingMutations.delete(mutation_id), 5000);

Saat event RTDB masuk:
  if (localPendingMutations.has(event.mutation_id)) return;  // ignore own
  // else → apply ke store
```

## Larangan

1. **Jangan refetch seluruh board** setelah setiap mutation sukses. Cukup terima response atau event.
2. **Jangan tambah spinner** di interaksi drag-and-drop, reorder, inline edit.
3. **Jangan trust state lokal untuk permission.** Tombol yang user hover boleh disembunyikan berdasarkan permission snapshot, tapi mutation tetap harus cek server-side.
4. **Jangan generate ID di server untuk create.** UUID selalu dari frontend.
5. **Jangan pakai localStorage untuk pending mutations.** Gunakan IndexedDB supaya queue bertahan di tab baru.
6. **Jangan debouce move/drop.** Itu harus instan.

## Pesan Error Bahasa Indonesia (Rollback Toast)

- Permission denied: *"Anda tidak memiliki izin untuk melakukan tindakan ini."*
- Version conflict: *"Kartu ini sudah diperbarui oleh pengguna lain. Data telah disegarkan."*
- Network error (offline): *"Tidak ada koneksi. Perubahan akan dikirim ulang saat kembali online."*
- Server error 5xx: *"Terjadi kesalahan di server. Silakan coba lagi sebentar."*
- Validation error: *"Data yang dimasukkan tidak valid: {detail}."*
- Rate limit: *"Terlalu banyak permintaan. Mohon tunggu sebentar."*
