// apps/worker/src/workspaces/__tests__/idempotency.test.ts
//
// Pure-ish unit test for the idempotency helper. We inject a fake D1 stub so
// we don't need miniflare. Covers:
//   * proceed when the mutation_id is unseen
//   * replay when cached succeeded response is available
//   * conflict when same id but different request hash
//   * proceed again when prior row exists as in_flight (ready to retry)

import { describe, expect, it } from 'vitest';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../workspace-idempotency.js';

interface FakeRow {
  id: string;
  mutation_id: string;
  scope: string;
  request_hash: string;
  status: 'in_flight' | 'succeeded' | 'failed';
  response_json: string | null;
}

function makeFakeDb(initial: FakeRow | null = null) {
  let current: FakeRow | null = initial ? { ...initial } : null;
  const events: Array<{ kind: string; sql: string; params: unknown[] }> = [];

  function prepare(sql: string) {
    return {
      bind: (...params: unknown[]) => ({
        first: async () => {
          if (sql.includes('SELECT') && current?.mutation_id === params[0]) {
            return current;
          }
          return null;
        },
        run: async () => {
          events.push({ kind: 'run', sql, params });
          if (sql.startsWith('INSERT')) {
            current = {
              id: String(params[0]),
              mutation_id: String(params[1]),
              scope: String(params[3]),
              request_hash: String(params[4]),
              status: 'in_flight',
              response_json: null,
            };
          }
          if (sql.startsWith('UPDATE')) {
            if (!current) return { success: true };
            if (sql.includes("'succeeded'")) {
              current = {
                ...current,
                status: 'succeeded',
                response_json: String(params[0]),
              };
            } else if (sql.includes("'failed'")) {
              current = { ...current, status: 'failed' };
            }
          }
          return { success: true };
        },
      }),
    };
  }

  // Cast to D1Database-like since we only use prepare().
  const db = { prepare } as unknown as import('@cloudflare/workers-types').D1Database;
  return {
    db,
    events,
    current: () => current,
  };
}

describe('beginIdempotentMutation', () => {
  it('proceeds on first call', async () => {
    const { db } = makeFakeDb();
    const hash = await hashRequestPayload({ name: 'foo' });
    const result = await beginIdempotentMutation({
      db,
      mutationId: '00000000-0000-4000-8000-000000000001',
      actorId: 'user-1',
      scope: 'workspace.create',
      requestHash: hash,
    });
    expect(result.kind).toBe('proceed');
  });

  it('replays cached succeeded response on second call', async () => {
    const { db } = makeFakeDb();
    const mutationId = '00000000-0000-4000-8000-000000000001';
    const hash = await hashRequestPayload({ name: 'foo' });

    await beginIdempotentMutation({
      db,
      mutationId, actorId: 'u', scope: 'x', requestHash: hash,
    });
    await completeIdempotentMutation(db, mutationId, { workspace: { id: 'ws' } });

    const replay = await beginIdempotentMutation<{ workspace: { id: string } }>({
      db,
      mutationId, actorId: 'u', scope: 'x', requestHash: hash,
    });
    expect(replay.kind).toBe('replay');
    if (replay.kind === 'replay') {
      expect(replay.response.workspace.id).toBe('ws');
    }
  });

  it('throws conflict when same mutation_id but different hash', async () => {
    const { db } = makeFakeDb();
    const mutationId = '00000000-0000-4000-8000-000000000002';
    await beginIdempotentMutation({
      db, mutationId, actorId: 'u', scope: 'x',
      requestHash: await hashRequestPayload({ a: 1 }),
    });
    await expect(
      beginIdempotentMutation({
        db, mutationId, actorId: 'u', scope: 'x',
        requestHash: await hashRequestPayload({ a: 2 }),
      }),
    ).rejects.toThrow(/sudah pernah digunakan dengan isi berbeda/);
  });

  it('returns proceed when prior row is in_flight (allow retry)', async () => {
    const { db } = makeFakeDb({
      id: 'id1',
      mutation_id: '00000000-0000-4000-8000-000000000003',
      scope: 'x',
      request_hash: 'hash-1',
      status: 'in_flight',
      response_json: null,
    });
    const out = await beginIdempotentMutation({
      db,
      mutationId: '00000000-0000-4000-8000-000000000003',
      actorId: 'u', scope: 'x',
      requestHash: 'hash-1',
    });
    expect(out.kind).toBe('proceed');
  });
});
