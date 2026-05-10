// apps/worker/src/purge/__tests__/purge-safety-service.test.ts

import { describe, expect, it } from 'vitest';
import {
  PURGE_ELIGIBLE_TABLES,
  assertTableSafeToPurge,
  isCurrentStateTable,
  isPurgeEligibleTable,
} from '../purge-safety-service.js';

describe('purge safety', () => {
  it('hanya mengizinkan tabel lifecycle logs', () => {
    for (const table of PURGE_ELIGIBLE_TABLES) {
      expect(isPurgeEligibleTable(table)).toBe(true);
    }
  });

  it('menolak tabel current-state aktif', () => {
    expect(isCurrentStateTable('users')).toBe(true);
    expect(isCurrentStateTable('workspaces')).toBe(true);
    expect(isCurrentStateTable('boards')).toBe(true);
    expect(isCurrentStateTable('cards')).toBe(true);
    expect(isCurrentStateTable('activity_logs')).toBe(false);
  });

  it('assertTableSafeToPurge throw untuk tabel current-state', () => {
    expect(() => assertTableSafeToPurge('users')).toThrow();
    expect(() => assertTableSafeToPurge('workspaces')).toThrow();
    expect(() => assertTableSafeToPurge('cards')).toThrow();
  });

  it('assertTableSafeToPurge lolos untuk tabel dalam whitelist', () => {
    expect(() => assertTableSafeToPurge('activity_logs')).not.toThrow();
    expect(() => assertTableSafeToPurge('realtime_outbox')).not.toThrow();
    expect(() => assertTableSafeToPurge('notifications')).not.toThrow();
    expect(() =>
      assertTableSafeToPurge('telegram_notification_logs'),
    ).not.toThrow();
  });

  it('assertTableSafeToPurge menolak tabel yang tidak terdaftar', () => {
    expect(() => assertTableSafeToPurge('random_table')).toThrow();
  });
});
