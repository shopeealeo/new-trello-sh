// apps/worker/src/realtime/__tests__/realtime-static.test.ts
//
// Static guard untuk memastikan tahap 12 mematuhi aturan ketat: tidak ada
// FIREBASE_PRIVATE_KEY atau service account JSON di source frontend; endpoint
// publisher hanya memeriksa header X-Realtime-Publisher-Secret.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));

function readFromWorker(rel: string): string {
  return fs.readFileSync(path.join(here, '..', rel), 'utf8');
}

function readFromRepo(rel: string): string {
  return fs.readFileSync(path.join(here, '..', '..', '..', '..', '..', rel), 'utf8');
}

describe('realtime static guards', () => {
  it('publisher endpoint memakai header secret dan pesan Bahasa Indonesia', () => {
    const src = readFromWorker('../routes/realtime.ts');
    expect(src).toContain("X-Realtime-Publisher-Secret");
    expect(src).toContain('Akses publisher realtime ditolak.');
    expect(src).toContain('REALTIME_PUBLISHER_SECRET');
  });

  it('frontend tidak memakai FIREBASE_PRIVATE_KEY', () => {
    const realtimeClient = readFromRepo('apps/web/src/lib/firebase/realtime.ts');
    const clientInit = readFromRepo('apps/web/src/lib/firebase/client.ts');
    expect(realtimeClient).not.toContain('FIREBASE_PRIVATE_KEY');
    expect(clientInit).not.toContain('FIREBASE_PRIVATE_KEY');
  });

  it('frontend tidak menulis ke path /events realtime', () => {
    const realtimeClient = readFromRepo('apps/web/src/lib/firebase/realtime.ts');
    expect(realtimeClient).not.toMatch(/\bset\(ref\(/);
    expect(realtimeClient).not.toMatch(/\bpush\(ref\(/);
    expect(realtimeClient).not.toMatch(/\bupdate\(ref\(/);
    // Import SDK realtime tidak boleh membawa writer.
    expect(realtimeClient).not.toContain("import { set ");
    expect(realtimeClient).not.toContain(", set ");
    expect(realtimeClient).not.toContain(", push ");
    expect(realtimeClient).not.toContain(", update ");
  });

  it('publisher service memakai metode PUT idempotent', () => {
    const src = readFromWorker('../realtime/firebase-rtdb-client.ts');
    expect(src).toContain("method: 'PUT'");
    expect(src).toContain('.json');
  });

  it('no refetch ping: store event envelope memiliki payload fields', () => {
    const sharedRealtime = readFromRepo('packages/shared/src/realtime.ts');
    expect(sharedRealtime).toContain('entity_type');
    expect(sharedRealtime).toContain('before');
    expect(sharedRealtime).toContain('after');
    expect(sharedRealtime).toContain('server_revision');
  });
});
