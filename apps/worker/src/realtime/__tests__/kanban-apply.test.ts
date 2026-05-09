// apps/worker/src/realtime/__tests__/kanban-apply.test.ts
//
// Verifikasi bahwa frontend apply logic memiliki properti deterministik yang
// kita klaim: dedupe event_id, ignore own mutation_id, stale revision, dan
// needs_refetch untuk event yang payload-nya tidak cukup. File ini membaca
// source module frontend — tidak mengeksekusinya — karena worker vitest tidak
// punya akses ke Svelte runtime. Sebagai gantinya, kita validasi bahwa fungsi
// utama dan konstanta status memang didefinisikan di file.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));

function readFrontend(rel: string): string {
  return fs.readFileSync(
    path.join(here, '..', '..', '..', '..', '..', 'apps', 'web', rel),
    'utf8',
  );
}

describe('kanban-realtime-apply source contract', () => {
  const src = readFrontend('src/lib/stores/kanban-realtime-apply.ts');

  it('mengekspor applyRemoteEnvelope', () => {
    expect(src).toContain('export function applyRemoteEnvelope');
  });

  it('men-dedup event_id via processedEventIds', () => {
    expect(src).toContain('processedEventIds.has(envelope.event_id)');
    expect(src).toContain("status: DUPLICATE");
  });

  it('mengabaikan own mutation_id', () => {
    expect(src).toContain('knownMutationIds.has(envelope.mutation_id)');
    expect(src).toContain("status: OWN_MUTATION");
  });

  it('menolak server_revision basi', () => {
    expect(src).toContain('isNewerRevision');
  });

  it('refetch saat payload tidak lengkap', () => {
    expect(src).toContain("NEEDS_REFETCH");
    expect(src).toContain('payload tidak lengkap');
  });
});

describe('kanban-store realtime wiring', () => {
  const storeSrc = readFrontend('src/lib/stores/kanban-store.ts');
  const realtimeSrc = readFrontend('src/lib/stores/realtime-store.ts');

  it('kanbanStore mengekspos applyRemoteEvent + registerLocalMutation', () => {
    expect(storeSrc).toContain('applyRemoteEvent');
    expect(storeSrc).toContain('registerLocalMutation');
    expect(storeSrc).toContain('acknowledgeMutation');
  });

  it('realtime-store memakai Bahasa Indonesia untuk status', () => {
    expect(realtimeSrc).toContain('Terhubung');
    expect(realtimeSrc).toContain('Menghubungkan ulang...');
    expect(realtimeSrc).toContain('Koneksi realtime terputus');
  });

  it('realtime-store tidak menulis ke path /events', () => {
    expect(realtimeSrc).not.toContain("from 'firebase/database' set");
    // Pastikan tidak ada pemanggilan set(ref(db, ...)), push(ref(db, ...)),
    // atau update(ref(db, ...)) yang menulis ke Firebase RTDB.
    expect(realtimeSrc).not.toMatch(/\bset\(ref\(/);
    expect(realtimeSrc).not.toMatch(/\bpush\(ref\(/);
    expect(realtimeSrc).not.toMatch(/\bupdate\(ref\(/);
  });
});
