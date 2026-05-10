// apps/worker/src/cron/__tests__/cron-dispatcher.test.ts

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { handleScheduled, isCronMasterEnabled } from '../cron-dispatcher.js';
import type { Env } from '../../env.js';

vi.mock('../media-cron-job.js', () => ({
  isMediaCronEnabled: (env: Env) => env.CRON_MEDIA_PROCESSOR_ENABLED !== 'false',
  runMediaCronJob: vi.fn(async () => ({
    processed: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    failed_final: 0,
  })),
}));
vi.mock('../realtime-publisher-cron-job.js', () => ({
  isRealtimeCronEnabled: (env: Env) =>
    env.CRON_REALTIME_PUBLISHER_ENABLED !== 'false',
  runRealtimePublisherCronJob: vi.fn(async () => ({
    total: 0,
    published: 0,
    failed: 0,
    skipped: 0,
  })),
}));
vi.mock('../cleanup-job.js', () => ({
  runCleanupFinishedJobs: vi.fn(async () => ({
    idempotency_deleted: 0,
    cron_runs_deleted: 0,
  })),
}));
vi.mock('../../backup/backup-job.js', () => ({
  isBackupEnabled: (env: Env) => env.CRON_BACKUP_ENABLED !== 'false',
  runBackupRetry: vi.fn(async () => ({
    target_month: '2026-02',
    run_id: 'run-1',
    status: 'success',
    rows_exported: 10,
    bytes_exported: 1024,
  })),
  runMonthlyBackupKickoff: vi.fn(async () => ({
    target_month: '2026-02',
    run_id: 'run-1',
    status: 'success',
    rows_exported: 10,
    bytes_exported: 1024,
  })),
}));
vi.mock('../../purge/purge-job.js', () => ({
  isPurgeEnabled: (env: Env) => env.CRON_PURGE_ENABLED !== 'false',
  runPurgeAfterBackup: vi.fn(async () => ({
    target_month: '2026-02',
    run_id: 'run-1',
    status: 'success',
    rows_deleted: 0,
    per_table: [],
  })),
}));
vi.mock('../cron-log-service.js', () => ({
  recordCronStart: vi.fn(async () => ({
    id: 'log-1',
    startedAt: 0,
    name: 'realtime_publisher',
    dbType: 'outbox_retry',
  })),
  recordCronFinish: vi.fn(async () => undefined),
}));
vi.mock('../../notifications/operational-telegram-service.js', () => ({
  sendOperationalNotification: vi.fn(async () => ({
    ok: true,
    status: 'sent',
    log_id: 'tg-1',
  })),
}));

function fakeEnv(overrides: Partial<Env> = {}): Env {
  const db = {} as unknown as D1Database;
  return {
    DB: db,
    FIREBASE_PROJECT_ID: 'test',
    CRON_ENABLED: 'true',
    CRON_REALTIME_PUBLISHER_ENABLED: 'true',
    CRON_MEDIA_PROCESSOR_ENABLED: 'true',
    CRON_BACKUP_ENABLED: 'true',
    CRON_PURGE_ENABLED: 'true',
    CRON_TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
    ...overrides,
  };
}

describe('handleScheduled dispatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('menjalankan realtime + media untuk cron */5 * * * *', async () => {
    const summary = await handleScheduled(
      { cron: '*/5 * * * *' },
      fakeEnv(),
    );
    const names = summary.jobs.map((j) => j.name);
    expect(names).toContain('realtime_publisher');
    expect(names).toContain('media_processor');
  });

  it('menjalankan monthly_backup untuk cron 0 18 1 * *', async () => {
    const summary = await handleScheduled(
      { cron: '0 18 1 * *' },
      fakeEnv(),
    );
    expect(summary.jobs.map((j) => j.name)).toContain('monthly_backup');
  });

  it('menjalankan daily_backup_retry + purge untuk cron 0 19 * * *', async () => {
    const summary = await handleScheduled(
      { cron: '0 19 * * *' },
      fakeEnv(),
    );
    const names = summary.jobs.map((j) => j.name);
    expect(names).toContain('daily_backup_retry');
    expect(names).toContain('purge_after_backup');
  });

  it('menjalankan purge + cleanup untuk cron 30 19 * * *', async () => {
    const summary = await handleScheduled(
      { cron: '30 19 * * *' },
      fakeEnv(),
    );
    const names = summary.jobs.map((j) => j.name);
    expect(names).toContain('purge_after_backup');
    expect(names).toContain('cleanup_finished_jobs');
  });

  it('skip job saat CRON_ENABLED=false', async () => {
    const summary = await handleScheduled(
      { cron: '*/5 * * * *' },
      fakeEnv({ CRON_ENABLED: 'false' }),
    );
    expect(summary.jobs.length).toBe(0);
  });

  it('skip media job saat CRON_MEDIA_PROCESSOR_ENABLED=false', async () => {
    const summary = await handleScheduled(
      { cron: '*/5 * * * *' },
      fakeEnv({ CRON_MEDIA_PROCESSOR_ENABLED: 'false' }),
    );
    const media = summary.jobs.find((j) => j.name === 'media_processor');
    expect(media?.status).toBe('skipped');
  });

  it('isCronMasterEnabled mengikuti env', () => {
    expect(isCronMasterEnabled(fakeEnv({ CRON_ENABLED: 'true' }))).toBe(true);
    expect(isCronMasterEnabled(fakeEnv({ CRON_ENABLED: 'false' }))).toBe(false);
    expect(isCronMasterEnabled(fakeEnv({ CRON_ENABLED: undefined }))).toBe(true);
  });
});
