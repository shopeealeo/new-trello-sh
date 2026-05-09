// apps/worker/src/activity/__tests__/activity-query-service.test.ts
//
// Tes ringan untuk query activity dengan fake D1 yang merekam SQL + bind.

import { describe, expect, it } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { queryActivity } from '../activity-query-service.js';
import { deriveActivityViewerContext } from '../activity-visibility-service.js';

function fakeDb(): {
  db: D1Database;
  calls: { sql: string; bound: unknown[] }[];
} {
  const calls: { sql: string; bound: unknown[] }[] = [];
  const prepare = (sql: string) => {
    let bound: unknown[] = [];
    return {
      bind(...args: unknown[]) {
        bound = args;
        return this;
      },
      async first() {
        return null;
      },
      async all() {
        calls.push({ sql, bound });
        return { success: true, results: [] };
      },
      async run() {
        return {};
      },
    };
  };
  const db = { prepare } as unknown as D1Database;
  return { db, calls };
}

describe('queryActivity (filter shape)', () => {
  const viewer = deriveActivityViewerContext({
    workspaceRole: 'member',
    boardRole: null,
    canViewAuditLog: false,
  });

  it('memakai parameter bind untuk filter category dan q', async () => {
    const { db, calls } = fakeDb();
    await queryActivity({
      db,
      scope: { kind: 'workspace', workspace_id: 'ws-1' },
      filters: {
        category: 'edits',
        entity_type: null,
        entity_id: null,
        actor_id: null,
        q: 'desain',
        from: 1000,
        to: 2000,
        limit: 10,
        cursor: null,
      },
      viewer,
    });
    expect(calls.length).toBeGreaterThanOrEqual(1);
    const [{ sql, bound }] = calls;
    expect(sql).toContain('a.summary LIKE ?');
    // workspace scope + visibility scopes + categories + filters + limit
    expect(bound).toContain('edits');
    expect(bound.some((v) => String(v).includes('%desain%'))).toBe(true);
    expect(bound).toContain(1000);
    expect(bound).toContain(2000);
  });

  it('tidak mengizinkan visibility system_only untuk user non-audit', async () => {
    const { db, calls } = fakeDb();
    await queryActivity({
      db,
      scope: { kind: 'workspace', workspace_id: 'ws-1' },
      filters: {
        category: null,
        entity_type: null,
        entity_id: null,
        actor_id: null,
        q: null,
        from: null,
        to: null,
        limit: 10,
        cursor: null,
      },
      viewer,
    });
    const [{ bound }] = calls;
    expect(bound).not.toContain('system_only');
    expect(bound).not.toContain('internal');
  });

  it('external_client hanya mendapat scope external_visible', async () => {
    const { db, calls } = fakeDb();
    const ctx = deriveActivityViewerContext({
      workspaceRole: 'limited_guest',
      boardRole: 'external_client',
      canViewAuditLog: false,
    });
    await queryActivity({
      db,
      scope: { kind: 'board', board_id: 'b-1' },
      filters: {
        category: null,
        entity_type: null,
        entity_id: null,
        actor_id: null,
        q: null,
        from: null,
        to: null,
        limit: 5,
        cursor: null,
      },
      viewer: ctx,
    });
    const [{ bound }] = calls;
    expect(bound).toContain('external_visible');
    expect(bound).not.toContain('workspace_members');
    expect(bound).not.toContain('board_members');
  });
});
