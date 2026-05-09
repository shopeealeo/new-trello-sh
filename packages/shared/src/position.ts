// packages/shared/src/position.ts
//
// Fractional string indexing ringan untuk urutan list/card di Kanban.
// Tujuan MVP: stabil untuk drag-and-drop, bisa sisip di antara dua item tanpa
// reorder batch, dan aman dipakai sebagai TEXT NOT NULL di D1 (schema Tahap 4).
//
// Batasan (by design):
//   - String akan bertambah panjang saat banyak sisipan di satu titik yang
//     sama. Untuk MVP dengan skala kanban papan tipikal (puluhan list /
//     ratusan card) ini dapat diterima.
//   - Jika panjang string melewati batas `MAX_POSITION_LENGTH` kita memicu
//     `needsPositionRebalance` = true. Rebalance runtime penuh (LexoRank
//     penuh) bisa dievaluasi pada Tahap 16.
//   - Karakter yang dipakai: digit 32..126 (lihat `ALPHABET_MIN`/`ALPHABET_MAX`)
//     untuk membuat ordering lexicographic stabil memakai perbandingan string
//     standar JavaScript/SQLite.
//
// Kontrak:
//   - `getInitialPosition()` mengembalikan karakter "tengah".
//   - `getPositionAfter(prev)` mengembalikan posisi di sisi kanan `prev`.
//   - `getPositionBefore(next)` mengembalikan posisi di sisi kiri `next`.
//   - `getPositionBetween(prev, next)` mengembalikan posisi di antara `prev`
//     dan `next` yang `prev < hasil < next`.
//   - Operasi tidak merusak input (pure).

/** Batas karakter ASCII yang dipakai (inklusif). */
export const ALPHABET_MIN = 32; // space
export const ALPHABET_MAX = 126; // ~
const ALPHABET_SIZE = ALPHABET_MAX - ALPHABET_MIN + 1;

/** Karakter tengah dipakai sebagai seed awal. */
const MIDDLE_CHAR = String.fromCharCode(
  Math.floor((ALPHABET_MIN + ALPHABET_MAX) / 2),
);
const MIN_CHAR = String.fromCharCode(ALPHABET_MIN);

/** Panjang maksimum yang disarankan untuk position. Di atas ini disarankan
 *  rebalance agar insert-between selanjutnya tidak blow up. */
export const MAX_POSITION_LENGTH = 64;

function isValidChar(ch: string): boolean {
  if (ch.length !== 1) return false;
  const code = ch.charCodeAt(0);
  return code >= ALPHABET_MIN && code <= ALPHABET_MAX;
}

function assertValidPosition(value: string, name: string): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Position ${name} harus string non-kosong.`);
  }
  for (const ch of value) {
    if (!isValidChar(ch)) {
      throw new Error(
        `Position ${name} mengandung karakter di luar ASCII 0x20..0x7E.`,
      );
    }
  }
}

export function isValidPosition(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0) return false;
  for (const ch of value) {
    if (!isValidChar(ch)) return false;
  }
  return true;
}

/** Seed awal untuk list/card pertama pada papan/list baru. */
export function getInitialPosition(): string {
  return MIDDLE_CHAR;
}

/** Posisi tepat di antara `prev` dan `next`. Jika null di salah satu sisi,
 *  fungsi jatuh ke `getPositionAfter` atau `getPositionBefore`. */
export function getPositionBetween(
  prev: string | null,
  next: string | null,
): string {
  if (prev !== null) assertValidPosition(prev, 'prev');
  if (next !== null) assertValidPosition(next, 'next');

  if (prev !== null && next !== null && !(prev < next)) {
    throw new Error('Posisi prev harus lebih kecil daripada next.');
  }

  if (prev === null && next === null) return getInitialPosition();
  if (prev === null) return getPositionBefore(next as string);
  if (next === null) return getPositionAfter(prev);

  return midString(prev, next);
}

/** Posisi di kanan item terakhir. Menambahkan karakter di ujung rendah
 *  (MIDDLE_CHAR) di belakang — berkat ordering lexicographic, hasilnya
 *  lebih besar dari `prev` dan lebih kecil dari `prev + MAX_CHAR`. */
export function getPositionAfter(prev: string): string {
  assertValidPosition(prev, 'prev');
  // Jika karakter terakhir bisa dinaikkan satu, cukup naikkan.
  const lastCode = prev.charCodeAt(prev.length - 1);
  if (lastCode < ALPHABET_MAX - 1) {
    const bumped = String.fromCharCode(Math.min(lastCode + 1, ALPHABET_MAX - 1));
    // pastikan bumped > prev.slice(-1) secara lex; string "prev[:-1] + bumped"
    // selalu > prev selama bumped > last.
    return prev.slice(0, -1) + bumped;
  }
  // Kalau sudah mentok, tambahkan char tengah di belakang untuk tetap >.
  return prev + MIDDLE_CHAR;
}

/** Posisi di kiri item pertama. */
export function getPositionBefore(next: string): string {
  assertValidPosition(next, 'next');
  const firstCode = next.charCodeAt(0);
  if (firstCode > ALPHABET_MIN + 1) {
    const decremented = String.fromCharCode(firstCode - 1);
    return decremented + MIDDLE_CHAR;
  }
  // Jika first char sudah mendekati MIN, sisipkan di karakter kedua.
  if (next.length === 1) {
    return MIN_CHAR + MIDDLE_CHAR;
  }
  return MIN_CHAR + getPositionBefore(next.slice(1));
}

/**
 * Midpoint lexicographic string antara `a` dan `b` dengan a < b.
 * Algoritma: naikkan `a` secara bertahap sampai panjang melebihi b atau
 * karakter di posisi yang sama sudah lebih besar dari b; lalu cari karakter
 * perbedaan pertama dan sisipkan di antara keduanya.
 */
function midString(a: string, b: string): string {
  let result = '';
  const max = Math.max(a.length, b.length);

  for (let i = 0; i < max; i += 1) {
    const aCode = i < a.length ? a.charCodeAt(i) : ALPHABET_MIN;
    const bCode = i < b.length ? b.charCodeAt(i) : ALPHABET_MAX + 1;
    if (aCode === bCode) {
      result += String.fromCharCode(aCode);
      continue;
    }
    if (bCode - aCode > 1) {
      // Ada ruang di karakter ini — ambil titik tengah.
      const midCode = Math.floor((aCode + bCode) / 2);
      result += String.fromCharCode(midCode);
      // Hasil sudah strict between.
      return result;
    }
    // Selisih 1 karakter: ambil karakter a lalu perdalam.
    result += String.fromCharCode(aCode);
    const aRest = a.slice(i + 1);
    // Sisipkan di antara aRest dan "ujung" alfabet.
    result += getPositionAfter(aRest.length > 0 ? aRest : MIN_CHAR);
    return result;
  }

  // Jika `a` dan `b` identik sampai max (tidak seharusnya terjadi karena a<b)
  // — kembalikan a + karakter tengah sebagai fallback defensif.
  return a + MIDDLE_CHAR;
}

export interface HasPosition {
  position: string;
}

/** Urutkan stabil berdasarkan position (ascending lex). */
export function sortByPosition<T extends HasPosition>(items: T[]): T[] {
  return [...items].sort((x, y) => {
    if (x.position === y.position) return 0;
    return x.position < y.position ? -1 : 1;
  });
}

/** Heuristik: salah satu posisi mendekati batas panjang yang disarankan. */
export function needsPositionRebalance(items: HasPosition[]): boolean {
  for (const item of items) {
    if (item.position.length >= MAX_POSITION_LENGTH) return true;
  }
  return false;
}

/** Rebalance posisi sehingga menyebar merata di rentang alfabet.
 *  Dipakai hanya oleh maintenance script/future cron, bukan hot path. */
export function rebalancePositions<T extends HasPosition>(items: T[]): T[] {
  const sorted = sortByPosition(items);
  if (sorted.length === 0) return sorted;
  if (sorted.length === 1) {
    return [{ ...sorted[0]!, position: getInitialPosition() }];
  }
  // Sebar rata: gunakan alfabet ASCII tengah bergerak dalam range 2..124.
  const step = Math.max(
    1,
    Math.floor((ALPHABET_SIZE - 4) / (sorted.length + 1)),
  );
  return sorted.map((item, i) => ({
    ...item,
    position: String.fromCharCode(ALPHABET_MIN + 2 + (i + 1) * step),
  }));
}

/** Helper: hitung posisi untuk item baru yang mengambil tempat `newIndex`
 *  dalam array `sortedItems` (sudah ter-sort). newIndex boleh sama dengan
 *  sortedItems.length untuk append. */
export function computePositionForIndex(
  sortedItems: readonly HasPosition[],
  newIndex: number,
): string {
  if (newIndex < 0 || newIndex > sortedItems.length) {
    throw new Error('Indeks posisi di luar rentang yang valid.');
  }
  const prev = newIndex > 0 ? sortedItems[newIndex - 1]?.position ?? null : null;
  const next = newIndex < sortedItems.length ? sortedItems[newIndex]?.position ?? null : null;
  return getPositionBetween(prev, next);
}
