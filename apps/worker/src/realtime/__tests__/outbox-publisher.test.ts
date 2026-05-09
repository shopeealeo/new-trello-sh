// apps/worker/src/realtime/__tests__/outbox-publisher.test.ts
//
// Tes unit `publishPendingRealtimeOutbox` dengan D1 in-memory palsu.
// Kita simulasikan tabel realtime_outbox sebagai array plus driver yang
// cukup kaya untuk SELECT/UPDATE yang digunakan publisher.

import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../../env.js';
import type { RealtimeEventEnvelope } from '@new-trello/shared';
import { publishPendingRealtimeOutbox } from '../outbox-publisher.js';

interface OutboxRow {
  id: string;
  event_id: string;
  mutation_id: string | null;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  event_payload_json: string;
  status: 'pending' | 'published' | 'failed' | 'skipped';
  attempts: number;
  last_error: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

const EVENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORKSPACE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BOARD_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CARD_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function mkEnvelope(overrides: Partial<RealtimeEventEnvelope> = {}): RealtimeEventEnvelope {
  return {
    schema_version: 1,
    event_id: overrides.event_id ?? EVENT_ID,
    mutation_id: null,
    workspace_id: WORKSPACE_ID,
    board_id: BOARD_ID,
    entity_type: 'card',
    entity_id: CARD_ID,
    action: 'created',
    payload: {},
    before: {},
    after: { title: 'Halo' },
    actor_id: 'actor-1',
    actor_name: 'Andi',
    server_revision: 1,
    server_created_at: 1700000000000,
    deep_link_uri: `/w/${WORKSPACE_ID}/b/${BOARD_ID}?card=${CARD_ID}`,
    ...overrides,
  };
}

function mkRow(partial: Partial<OutboxRow>): OutboxRow {
  return {
    id: partial.id ?? crypto.randomUUID(),
    event_id: partial.event_id ?? crypto.randomUUID(),
    mutation_id: null,
    workspace_id: WORKSPACE_ID,
    board_id: BOARD_ID,
    entity_type: 'card',
    entity_id: CARD_ID,
    action: 'created',
    event_payload_json: partial.event_payload_json ?? JSON.stringify(mkEnvelope()),
    status: partial.status ?? 'pending',
    attempts: partial.attempts ?? 0,
    last_error: partial.last_error ?? null,
    published_at: null,
    created_at: partial.created_at ?? Date.now(),
    updated_at: partial.created_at ?? Date.now(),
  };
}

/** Driver D1 palsu yang menangani SELECT + UPDATE yang dipakai publisher. */
function createFakeDb(rows: OutboxRow[]): D1Database {
  function prepare(sql: string) {
    let bound: unknown[] = [];
    const s = sql.replace(/\s+/g, ' ').trim();
    return {
      bind(...args: unknown[]) {
        bound = args;
        return this;
      },
      async first<T>() {
        return null as T | null;
      },
      async all<T>() {
        if (s.startsWith('SELECT id, event_id')) {
          const [maxAttempts, limit] = bound as [number, number];
          const matched = rows
            .filter(
              (r) =>
                r.status === 'pending' ||
                (r.status === 'failed' && r.attempts < maxAttempts),
            )
            .sort((a, b) => a.created_at - b.created_at)
            .slice(0, limit);
          return {
            success: true,
            results: matched as unknown as T[],
          } as unknown as ReturnType<D1Database['prepare']>['all'] extends () => Promise<infer R> ? R : never;
        }
        throw new Error('Unsupported SELECT in test: ' + s);
      },
      async run() {
        if (s.startsWith("UPDATE realtime_outbox")) {
          if (s.includes("status = 'published'")) {
            const [, , attempts, id] = bound as [number, number, number, string];
            const row = rows.find((r) => r.id === id);
            if (row) {
              row.status = 'published';
              row.attempts = attempts;
              row.last_error = null;
            }
          } else if (s.includes("status = 'skipped'")) {
            const [attempts, reason, , id] = bound as [number, string, number, string];
            const row = rows.find((r) => r.id === id);
            if (row) {
              row.status = 'skipped';
              row.attempts = attempts;
              row.last_error = reason;
            }
          } else {
            // generic SET status = ? / attempts etc.
            const [status, attempts, reason, , id] = bound as [
              'failed' | 'skipped',
              number,
              string,
              number,
              string,
            ];
            const row = rows.find((r) => r.id === id);
            if (row) {
              row.status = status;
              row.attempts = attempts;
              row.last_error = reason;
            }
          }
          return {};
        }
        throw new Error('Unsupported RUN in test: ' + s);
      },
    };
  }
  return {
    prepare,
    async batch() {
      return [];
    },
    async exec() {
      return { count: 0, duration: 0 };
    },
  } as unknown as D1Database;
}

function mkEnv(rows: OutboxRow[]): Env {
  return {
    DB: createFakeDb(rows),
    FIREBASE_PROJECT_ID: 'test-project',
    FIREBASE_DATABASE_URL: 'https://test-project.firebaseio.com',
    REALTIME_PUBLISH_BATCH_SIZE: '10',
    REALTIME_MAX_ATTEMPTS: '3',
  } as unknown as Env;
}

describe('publishPendingRealtimeOutbox', () => {
  it('publish row pending lalu tandai published', async () => {
    const rows = [mkRow({ id: 'r1', status: 'pending' })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => ({ paths: [] }));
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: {
        publishFn: publishFn as unknown as Parameters<typeof publishPendingRealtimeOutbox>[1] extends
          | { deps?: { publishFn?: infer P } }
          | undefined
          ? P
          : never,
      },
    });
    expect(summary.published).toBe(1);
    expect(summary.failed).toBe(0);
    expect(summary.skipped).toBe(0);
    expect(rows[0].status).toBe('published');
    expect(rows[0].attempts).toBe(1);
    expect(publishFn).toHaveBeenCalledTimes(1);
  });
  it('tidak mempublish row yang sudah published', async () => {
    const rows = [mkRow({ id: 'r1', status: 'published' })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => ({ paths: [] }));
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: { publishFn: publishFn as never },
    });
    expect(summary.total).toBe(0);
    expect(publishFn).not.toHaveBeenCalled();
  });

  it('retry row failed bila attempts < max', async () => {
    const rows = [mkRow({ id: 'r1', status: 'failed', attempts: 1 })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => ({ paths: [] }));
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: { publishFn: publishFn as never },
    });
    expect(summary.published).toBe(1);
    expect(rows[0].attempts).toBe(2);
  });

  it('envelope rusak ditandai skipped permanen', async () => {
    const rows = [mkRow({ id: 'r1', event_payload_json: '{not-json' })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => ({ paths: [] }));
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: { publishFn: publishFn as never },
    });
    expect(summary.skipped).toBe(1);
    expect(publishFn).not.toHaveBeenCalled();
    expect(rows[0].status).toBe('skipped');
  });

  it('gagal publish tidak terminal meningkatkan attempts', async () => {
    const rows = [mkRow({ id: 'r1', status: 'pending' })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => {
      throw new Error('firebase.rtdb.put_failed: HTTP 500');
    });
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: { publishFn: publishFn as never },
    });
    expect(summary.failed).toBe(1);
    expect(rows[0].status).toBe('failed');
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].last_error).toContain('HTTP 500');
  });

  it('gagal publish terminal berubah menjadi skipped saat attempts melebihi max', async () => {
    const rows = [mkRow({ id: 'r1', status: 'failed', attempts: 2 })];
    const env = mkEnv(rows);
    const publishFn = vi.fn(async () => {
      throw new Error('firebase.rtdb.put_failed: HTTP 500');
    });
    const summary = await publishPendingRealtimeOutbox(env, {
      deps: { publishFn: publishFn as never },
    });
    // attempts baru = 3 == maxAttempts → terminal
    expect(summary.skipped).toBe(1);
    expect(rows[0].status).toBe('skipped');
  });
});
