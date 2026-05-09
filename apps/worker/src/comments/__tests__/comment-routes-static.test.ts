// apps/worker/src/comments/__tests__/comment-routes-static.test.ts

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
function readWorker(rel: string): string {
  return fs.readFileSync(path.join(here, '..', rel), 'utf8');
}

describe('comment routes static guards', () => {
  const routeSrc = readWorker('../routes/comments.ts');
  const serviceSrc = readWorker('comment-service.ts');

  it('create memakai requirePermission comment.create', () => {
    expect(routeSrc).toContain("requirePermission('comment.create'");
  });

  it('tidak ada DELETE FROM comments (soft delete only)', () => {
    expect(routeSrc).not.toMatch(/DELETE\s+FROM\s+comments/i);
    expect(serviceSrc).not.toMatch(/DELETE\s+FROM\s+comments/i);
  });

  it('service menulis activity_logs dan realtime_outbox dalam batch', () => {
    expect(serviceSrc).toContain('buildActivityLogInsert(');
    expect(serviceSrc).toContain('buildRealtimeOutboxInsert(');
    expect(serviceSrc).toContain('await batch(');
  });

  it('pesan user-facing Bahasa Indonesia', () => {
    expect(routeSrc).toContain('Komentar berhasil dikirim.');
    expect(routeSrc).toContain('Komentar berhasil diperbarui.');
    expect(routeSrc).toContain('Komentar berhasil dihapus.');
  });

  it('memakai idempotency helper', () => {
    expect(routeSrc).toContain('beginIdempotentMutation');
    expect(routeSrc).toContain('completeIdempotentMutation');
  });

  it('tidak ada string template di db.prepare', () => {
    expect(serviceSrc).not.toMatch(/db\.prepare\s*\(\s*`[^`]*\$\{/);
    expect(routeSrc).not.toMatch(/db\.prepare\s*\(\s*`[^`]*\$\{/);
  });

  it('update menolak jika server_revision basi', () => {
    expect(serviceSrc).toContain("'Komentar sudah diperbarui oleh pengguna lain.'");
  });
});
