// apps/worker/src/cron/__tests__/cleanup-job.test.ts

import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { runCleanupFinishedJobs } from '../cleanup-job.js';
import type { Env } from '../../env.js';

function fakeDb(counts: Record<string, number>): D1Database {
  const deletes: string[] = [];
  const prepare = (sql: string) => {
    return {
      bind() {
        return this;
      },
      async first() {
        const key = sqlKey(sql);
        return { c: counts[key] ?? 0 };
      },
      async all() {
        return { success: true, results: [] };
      },
      async run() {
        deletes.push(sqlKey(sql));
        return {};
      },
    };
  };
  const db = { prepare, __deletes: deletes } as unknown as D1Database;
  return db;
}

function sqlKey(sql: string): string {
  if (sql.includes('FROM idempotency_keys')) return 'idempotency';
  if (sql.includes('FROM cron_job_runs')) return 'cron_runs';
  if (sql.includes('FROM telegram_notification_logs')) return 'telegram';
  return 'other';
}

describe('runCleanupFinishedJobs', () => {
  it('mengembalikan rows_deleted akurat dari COUNT pra-DELETE', async () => {
    const env: Env = {
      DB: fakeDb({ idempotency: 5, cron_runs: 10, telegram: 3 }),
      FIREBASE_PROJECT_ID: 'test',
    };
    const summary = await runCleanupFinishedJobs(env);
    expect(summary.idempotency_deleted).toBe(5);
    expect(summary.cron_runs_deleted).toBe(10);
    expect(summary.telegram_logs_deleted).toBe(3);
  });

  it('skip DELETE saat count nol', async () => {
    const env: Env = {
      DB: fakeDb({ idempotency: 0, cron_runs: 0, telegram: 0 }),
      FIREBASE_PROJECT_ID: 'test',
    };
    const summary = await runCleanupFinishedJobs(env);
    expect(summary.idempotency_deleted).toBe(0);
    expect(summary.cron_runs_deleted).toBe(0);
    expect(summary.telegram_logs_deleted).toBe(0);
  });
});
