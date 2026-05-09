// apps/worker/src/kanban/__tests__/kanban-routes-static.test.ts
//
// Static guardrails: semua mutation Kanban di Worker harus lewat prepared
// statement (no string interpolation), tidak ada hard DELETE untuk lists/cards,
// dan semua pesan user-facing dalam Bahasa Indonesia. Test ini membaca source
// mentah — jadi tidak butuh D1/miniflare.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(here, '..', relativePath), 'utf8');
}

describe('kanban routes static guards', () => {
  const files = [
    readSource('list-service.ts'),
    readSource('card-service.ts'),
    readSource('kanban-service.ts'),
    readSource('../routes/lists.ts'),
    readSource('../routes/cards.ts'),
    readSource('../routes/kanban.ts'),
  ];

  it('tidak mengandung DELETE FROM lists/cards tanpa WHERE soft-delete', () => {
    for (const src of files) {
      expect(src).not.toMatch(/DELETE\s+FROM\s+lists/i);
      expect(src).not.toMatch(/DELETE\s+FROM\s+cards/i);
    }
  });

  it('tidak mengandung string template di dalam db.prepare()', () => {
    for (const src of files) {
      expect(src).not.toMatch(/db\s*\.prepare\s*\(\s*`[^`]*\$\{/);
    }
  });

  it('soft-delete update menggunakan prepared statement dengan bind(...)', () => {
    const listService = readSource('list-service.ts');
    const cardService = readSource('card-service.ts');
    expect(listService).toMatch(/UPDATE\s+lists\s+SET[\s\S]*deleted_at\s*=\s*\?/);
    expect(cardService).toMatch(/UPDATE\s+cards\s+SET[\s\S]*deleted_at\s*=\s*\?/);
  });

  it('semua pesan sukses Bahasa Indonesia', () => {
    const cardRoutes = readSource('../routes/cards.ts');
    const listRoutes = readSource('../routes/lists.ts');
    expect(cardRoutes).toContain('Kartu berhasil dipindahkan.');
    expect(cardRoutes).toContain('Kartu berhasil diarsipkan.');
    expect(cardRoutes).toContain('Kartu berhasil dipulihkan.');
    expect(cardRoutes).toContain('Kartu berhasil dihapus.');
    expect(listRoutes).toContain('Daftar berhasil dipindahkan.');
    expect(listRoutes).toContain('Daftar berhasil diarsipkan.');
    expect(listRoutes).toContain('Daftar berhasil dipulihkan.');
    expect(listRoutes).toContain('Daftar berhasil dihapus.');
  });

  it('semua handler mutation memakai requirePermission', () => {
    const cardRoutes = readSource('../routes/cards.ts');
    const listRoutes = readSource('../routes/lists.ts');
    // Spot check: create/update/move/archive/restore/delete masing-masing.
    for (const keyword of [
      "requirePermission('card.create'",
      "requirePermission('card.update'",
      "requirePermission('card.move'",
      "requirePermission('card.archive'",
      "requirePermission('card.restore'",
      "requirePermission('card.delete'",
    ]) {
      expect(cardRoutes).toContain(keyword);
    }
    for (const keyword of [
      "requirePermission('list.create'",
      "requirePermission('list.update'",
      "requirePermission('list.move'",
      "requirePermission('list.archive'",
      "requirePermission('list.restore'",
      "requirePermission('list.delete'",
      "requirePermission('list.preference.update_own'",
    ]) {
      expect(listRoutes).toContain(keyword);
    }
  });

  it('activity log dan realtime outbox ditulis oleh service', () => {
    const listService = readSource('list-service.ts');
    const cardService = readSource('card-service.ts');
    expect(listService).toContain('buildActivityLogInsert(');
    expect(listService).toContain('buildRealtimeOutboxInsert(');
    expect(cardService).toContain('buildActivityLogInsert(');
    expect(cardService).toContain('buildRealtimeOutboxInsert(');
  });

  it('idempotency helper dipakai di setiap mutation', () => {
    const listRoutes = readSource('../routes/lists.ts');
    const cardRoutes = readSource('../routes/cards.ts');
    expect(listRoutes).toMatch(/beginIdempotentMutation/);
    expect(listRoutes).toMatch(/completeIdempotentMutation/);
    expect(cardRoutes).toMatch(/beginIdempotentMutation/);
    expect(cardRoutes).toMatch(/completeIdempotentMutation/);
  });
});
