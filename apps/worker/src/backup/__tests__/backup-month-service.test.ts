// apps/worker/src/backup/__tests__/backup-month-service.test.ts

import { describe, expect, it } from 'vitest';
import {
  currentBackupMonth,
  resolveRetentionMonths,
  resolveTargetBackupMonth,
} from '../backup-month-service.js';

function fakeEnv(retention?: string) {
  return { DB: {} as never, FIREBASE_PROJECT_ID: 'test', RETENTION_MONTHS: retention } as never;
}

describe('backup month service', () => {
  it('mengembalikan bulan target 3 bulan sebelum bulan ini (Mei 2026 → Feb 2026)', () => {
    const now = Date.UTC(2026, 4, 15); // 15 Mei 2026
    expect(resolveTargetBackupMonth(fakeEnv('3'), now)).toBe('2026-02');
  });

  it('default retention = 3 saat env tidak terdefinisi', () => {
    expect(resolveRetentionMonths(fakeEnv(undefined))).toBe(3);
  });

  it('menolak nilai retention non-positif dan memakai default', () => {
    expect(resolveRetentionMonths(fakeEnv('0'))).toBe(3);
    expect(resolveRetentionMonths(fakeEnv('-1'))).toBe(3);
    expect(resolveRetentionMonths(fakeEnv('abc'))).toBe(3);
  });

  it('currentBackupMonth memakai UTC', () => {
    const now = Date.UTC(2026, 4, 15);
    expect(currentBackupMonth(now)).toBe('2026-05');
  });
});
