// apps/worker/src/media/__tests__/media-job-service.test.ts

import { describe, expect, it } from 'vitest';
import { computeNextRetryState } from '../media-job-service.js';

describe('computeNextRetryState', () => {
  const base = {
    maxAttemptsPerDay: 3,
    maxRetryDays: 7,
    now: 1_700_000_000_000,
  };

  it('tetap pending saat attempts_today < max', () => {
    const out = computeNextRetryState({
      ...base,
      attemptsTodayBefore: 0,
      dayIndexBefore: 1,
    });
    expect(out.nextStatus).toBe('pending');
    expect(out.attemptsToday).toBe(1);
    expect(out.dayIndex).toBe(1);
    expect(out.nextRetryAt).toBeGreaterThan(base.now);
  });

  it('masuk failed_for_day saat attempts_today habis', () => {
    const out = computeNextRetryState({
      ...base,
      attemptsTodayBefore: 2,
      dayIndexBefore: 1,
    });
    expect(out.nextStatus).toBe('failed_for_day');
    expect(out.dayIndex).toBe(2);
    expect(out.attemptsToday).toBe(0);
    expect(out.nextRetryAt).toBeGreaterThan(base.now);
  });

  it('masuk failed_final setelah melewati maxRetryDays', () => {
    const out = computeNextRetryState({
      ...base,
      attemptsTodayBefore: 2,
      dayIndexBefore: 7,
    });
    expect(out.nextStatus).toBe('failed_final');
    expect(out.nextRetryAt).toBeNull();
  });
});
