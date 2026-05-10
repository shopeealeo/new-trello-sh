// apps/worker/src/backup/__tests__/backup-payload-service.test.ts

import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  buildBackupPayload,
  estimatePayloadBytes,
} from '../backup-payload-service.js';
import type { Env } from '../../env.js';
import type { BackupTableSpec } from '../backup-types.js';

function fakeDb(rowsByTable: Record<string, Array<Record<string, unknown>>>): D1Database {
  const prepare = (sql: string) => {
    let bound: unknown[] = [];
    return {
      bind(...args: unknown[]) {
        bound = args;
        return this;
      },
      async all() {
        const match = /FROM (\w+)/.exec(sql);
        const table = match?.[1] ?? '';
        return { success: true, results: rowsByTable[table] ?? [] };
      },
      async first() {
        return null;
      },
      async run() {
        return {};
      },
      __bound: () => bound,
    };
  };
  return { prepare } as unknown as D1Database;
}

const env: Env = {
  DB: {} as unknown as D1Database,
  FIREBASE_PROJECT_ID: 'test',
  DATA_RETENTION_MODE: 'safe_current_state',
  GAS_BACKUP_SHARED_SECRET: 'secret-only-in-memory',
};

const specs: BackupTableSpec[] = [
  {
    table_name: 'activity_logs',
    columns: ['id', 'retention_month'],
    selectSql: 'SELECT id, retention_month FROM activity_logs WHERE retention_month <= ?',
  },
  {
    table_name: 'realtime_outbox',
    columns: ['id', 'retention_month'],
    selectSql: 'SELECT id, retention_month FROM realtime_outbox WHERE retention_month <= ?',
  },
];

describe('buildBackupPayload', () => {
  it('mengumpulkan semua tabel + kolom + row + checksum', async () => {
    const rowsByTable = {
      activity_logs: [{ id: 'a', retention_month: '2026-02' }],
      realtime_outbox: [{ id: 'r', retention_month: '2026-02' }],
    };
    const db = fakeDb(rowsByTable);
    const payload = await buildBackupPayload({
      db,
      env,
      backup_run_id: 'run-1',
      target_month: '2026-02',
      specs,
      now: 1_700_000_000_000,
    });
    expect(payload.backup_run_id).toBe('run-1');
    expect(payload.target_month).toBe('2026-02');
    expect(payload.metadata.schema_version).toBe(1);
    expect(payload.metadata.row_count).toBe(2);
    expect(payload.metadata.checksum.startsWith('sha256:')).toBe(true);
    expect(payload.tables).toHaveLength(2);
    expect(payload.tables[0]?.columns).toEqual(['id', 'retention_month']);
    expect(payload.tables[0]?.rows).toHaveLength(1);
    expect(payload.tables[0]?.checksum.startsWith('sha256:')).toBe(true);
  });

  it('menyisipkan secret namun tidak di checksum', async () => {
    const db = fakeDb({ activity_logs: [], realtime_outbox: [] });
    const payload = await buildBackupPayload({
      db,
      env,
      backup_run_id: 'run-1',
      target_month: '2026-02',
      specs,
    });
    expect(payload.secret).toBe('secret-only-in-memory');
    // Checksum dihitung dari body tanpa secret → sama untuk secret berbeda.
    const payload2 = await buildBackupPayload({
      db,
      env: { ...env, GAS_BACKUP_SHARED_SECRET: 'other' },
      backup_run_id: 'run-1',
      target_month: '2026-02',
      specs,
    });
    expect(payload2.metadata.checksum).toBe(payload.metadata.checksum);
  });

  it('estimatePayloadBytes menghasilkan angka > 0', async () => {
    const db = fakeDb({ activity_logs: [{ id: 'a', retention_month: '2026-02' }], realtime_outbox: [] });
    const payload = await buildBackupPayload({
      db,
      env,
      backup_run_id: 'run-1',
      target_month: '2026-02',
      specs,
    });
    expect(estimatePayloadBytes(payload)).toBeGreaterThan(0);
  });
});
