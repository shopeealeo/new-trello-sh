// apps/worker/src/backup/__tests__/backup-gas-client.test.ts

import { describe, expect, it, vi } from 'vitest';
import { computeGasUrlHash, sendBackupToGas } from '../backup-gas-client.js';
import type { Env } from '../../env.js';
import type { BackupPayload } from '../backup-types.js';

const payload: BackupPayload = {
  secret: 'shared-secret-xyz',
  backup_run_id: 'run-1',
  target_month: '2026-02',
  generated_at: 1_700_000_000_000,
  tables: [],
  metadata: {
    app: 'new-trello',
    schema_version: 1,
    retention_mode: 'safe_current_state',
    row_count: 0,
    checksum: 'sha256:0',
  },
};

const baseEnv: Env = {
  DB: {} as never,
  FIREBASE_PROJECT_ID: 'test',
  GAS_BACKUP_WEBAPP_URL: 'https://script.google.com/macros/s/REPLACE_ME/exec',
  GAS_BACKUP_SHARED_SECRET: 'shared-secret-xyz',
};

describe('sendBackupToGas', () => {
  it('menolak jika URL atau secret belum dikonfigurasi', async () => {
    const envMissing: Env = {
      DB: {} as never,
      FIREBASE_PROJECT_ID: 'test',
    };
    const res = await sendBackupToGas(envMissing, payload);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('belum dikonfigurasi');
  });

  it('mengirim header X-Backup-Secret dan JSON body', async () => {
    const calls: Array<{ url: string | URL; init: RequestInit }> = [];
    const fetchFn = vi.fn(async (input: string | URL, init: RequestInit | undefined) => {
      calls.push({ url: input, init: init ?? {} });
      return new Response(
        JSON.stringify({ ok: true, spreadsheet_id: 'sheet-1', spreadsheet_url: 'https://x' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const res = await sendBackupToGas(baseEnv, payload, { fetchFn });
    expect(res.ok).toBe(true);
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers['X-Backup-Secret']).toBe('shared-secret-xyz');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('menandai gagal saat response non-ok atau ok=false', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ ok: false, error: 'GAS_QUOTA_EXCEEDED', message: 'quota' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    const res = await sendBackupToGas(baseEnv, payload, { fetchFn });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('GAS_QUOTA_EXCEEDED');
  });

  it('menghitung hash URL GAS tanpa mengekspose URL asli', async () => {
    const hash = await computeGasUrlHash(baseEnv);
    expect(hash).toBeTruthy();
    expect(hash?.startsWith('sha256:')).toBe(true);
    expect(hash).not.toContain('REPLACE_ME');
  });
});
