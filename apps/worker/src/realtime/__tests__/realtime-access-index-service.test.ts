// apps/worker/src/realtime/__tests__/realtime-access-index-service.test.ts

import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import {
  buildBoardAccessIndex,
  buildWorkspaceAccessIndex,
  syncRealtimeAccessIndex,
} from '../realtime-access-index-service.js';
import type { Env } from '../../env.js';

function fakeDb(rowsBySql: Array<{ match: string; rows: unknown[] }>): D1Database {
  const prepare = (sql: string) => {
    const matcher = rowsBySql.find((m) => sql.includes(m.match));
    return {
      bind() {
        return this;
      },
      async first() {
        return null;
      },
      async all() {
        return { success: true, results: matcher?.rows ?? [] };
      },
      async run() {
        return {};
      },
    };
  };
  return { prepare } as unknown as D1Database;
}

describe('RTDB access index builder', () => {
  it('workspace: mengumpulkan (workspace_id, firebase_uid) dari workspace_members aktif', async () => {
    const db = fakeDb([
      {
        match: 'FROM workspace_members',
        rows: [
          { workspace_id: 'w1', firebase_uid: 'uid-1' },
          { workspace_id: 'w1', firebase_uid: 'uid-2' },
          { workspace_id: 'w2', firebase_uid: 'uid-1' },
        ],
      },
    ]);
    const rows = await buildWorkspaceAccessIndex(db);
    expect(rows).toHaveLength(3);
  });

  it('board: dedupe direct + full_workspace rows', async () => {
    const db = fakeDb([
      {
        match: 'FROM board_members',
        rows: [{ board_id: 'b1', firebase_uid: 'uid-1' }],
      },
      {
        match: 'FROM boards b',
        rows: [
          { board_id: 'b1', firebase_uid: 'uid-1' }, // duplikat
          { board_id: 'b2', firebase_uid: 'uid-1' },
          { board_id: 'b1', firebase_uid: 'uid-2' },
        ],
      },
    ]);
    const rows = await buildBoardAccessIndex(db);
    expect(rows).toHaveLength(3);
    const asKey = (r: { board_id: string; firebase_uid: string }) =>
      `${r.board_id}:${r.firebase_uid}`;
    expect(new Set(rows.map(asKey))).toEqual(
      new Set(['b1:uid-1', 'b1:uid-2', 'b2:uid-1']),
    );
  });

  it('syncRealtimeAccessIndex melakukan PUT per workspace dan board', async () => {
    const db = fakeDb([
      {
        match: 'FROM workspace_members',
        rows: [
          { workspace_id: 'w1', firebase_uid: 'uid-1' },
          { workspace_id: 'w2', firebase_uid: 'uid-2' },
        ],
      },
      {
        match: 'FROM board_members',
        rows: [{ board_id: 'b1', firebase_uid: 'uid-1' }],
      },
      {
        match: 'FROM boards b',
        rows: [],
      },
    ]);
    const env: Env = {
      DB: db,
      FIREBASE_PROJECT_ID: 'p',
      FIREBASE_DATABASE_URL: 'https://example.firebaseio.com',
    };
    const calls: Array<{ url: string; body: string }> = [];
    const fetchFn = (async (
      input: RequestInfo | URL,
      init: RequestInit | undefined,
    ) => {
      calls.push({
        url: typeof input === 'string' ? input : input.toString(),
        body: String((init?.body as string | undefined) ?? ''),
      });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const result = await syncRealtimeAccessIndex(env, {
      fetchImpl: fetchFn,
      tokenProvider: async () => ({ accessToken: 'tok', expiresAtMillis: Date.now() + 60_000 }),
    });
    expect(result.workspaces).toBe(2);
    expect(result.boards).toBe(1);
    expect(calls).toHaveLength(3);
    const workspaceCalls = calls.filter((c) =>
      c.url.includes('/access/workspaces/'),
    );
    expect(workspaceCalls).toHaveLength(2);
    const boardCall = calls.find((c) => c.url.includes('/access/boards/b1'));
    expect(boardCall).toBeDefined();
    expect(boardCall?.body).toContain('uid-1');
  });
});
