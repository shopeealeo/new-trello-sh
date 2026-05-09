// apps/worker/src/workspaces/__tests__/workspace-routes-static.test.ts
//
// Source-level guards for the Tahap 7 API. These are not full integration
// tests (miniflare is deferred to Tahap 16), but they cheaply enforce the
// most important rules of the spec:
//
//   * POST /workspaces does NOT use requirePermission('workspace.create_board')
//   * Every mutation route on workspaces/invitations/members writes
//     Activity_Logs and Realtime_Outbox (via the service layer)
//   * Idempotency is registered on mutation endpoints.
//   * User-facing error messages are Bahasa Indonesia.

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function read(relPath: string): string {
  return readFileSync(resolve(__dirname, '..', '..', relPath), 'utf-8');
}

describe('POST /workspaces policy', () => {
  const routes = read('routes/workspaces.ts');

  it('does NOT wrap POST / with requirePermission', () => {
    // The POST / handler starts with `workspaceRoutes.post('/', async (c)` —
    // no middleware between. The create_board permission is for existing
    // workspaces only.
    const postIndex = routes.indexOf("workspaceRoutes.post('/',");
    expect(postIndex).toBeGreaterThan(-1);
    const snippet = routes.slice(postIndex, postIndex + 400);
    expect(snippet).not.toMatch(/requirePermission\(['"]workspace\.create_board/);
  });

  it('requires is_master_account check', () => {
    expect(routes).toMatch(/subject\.is_master_account/);
    expect(routes).toMatch(/isActiveMasterAccount/);
  });

  it('has Bahasa Indonesia deny message for non-master', () => {
    expect(routes).toMatch(/Anda belum memiliki izin untuk membuat ruang kerja\./);
  });
});

describe('services: activity log + outbox present', () => {
  const files = [
    'workspace-service.ts',
    'workspace-invitation-service.ts',
    'workspace-member-service.ts',
  ];
  for (const rel of files) {
    it(`${rel} writes Activity_Logs and Realtime_Outbox`, () => {
      const src = readFileSync(resolve(__dirname, '..', rel), 'utf-8');
      expect(src).toMatch(/buildActivityLogInsert/);
      expect(src).toMatch(/buildRealtimeOutboxInsert/);
    });
  }
});

describe('idempotency on mutation routes', () => {
  const files = ['routes/workspaces.ts', 'routes/workspace-invitations.ts', 'routes/workspace-members.ts'];
  for (const f of files) {
    it(`${f} uses beginIdempotentMutation`, () => {
      const src = read(f);
      expect(src).toMatch(/beginIdempotentMutation/);
      expect(src).toMatch(/completeIdempotentMutation/);
    });
  }
});

describe('Bahasa Indonesia error messages', () => {
  const srcs = [
    read('routes/workspaces.ts'),
    read('routes/workspace-invitations.ts'),
    read('routes/workspace-members.ts'),
    read('workspaces/workspace-service.ts'),
    read('workspaces/workspace-invitation-service.ts'),
    read('workspaces/workspace-member-service.ts'),
  ];
  const expected = [
    'Anda belum memiliki izin untuk membuat ruang kerja.',
    'Ruang kerja tidak ditemukan atau Anda tidak memiliki akses.',
    'Ruang kerja sudah diperbarui oleh pengguna lain.',
    'User ini sudah menjadi anggota ruang kerja.',
    'Undangan berhasil dibuat.',
    'Undangan berhasil dicabut.',
    'Undangan tidak ditemukan.',
    'Undangan sudah kedaluwarsa.',
    'Undangan sudah dicabut.',
    'Email login tidak cocok dengan email undangan.',
    'Ruang kerja harus memiliki minimal satu pemilik.',
  ];
  const combined = srcs.join('\n');
  for (const phrase of expected) {
    it(`has "${phrase}"`, () => {
      expect(combined).toContain(phrase);
    });
  }
});

describe('soft delete only', () => {
  const svc = read('workspaces/workspace-service.ts');
  it('softDeleteWorkspace does NOT run DELETE FROM workspaces', () => {
    expect(svc).not.toMatch(/DELETE FROM workspaces/);
  });
  it('removeWorkspaceMember uses UPDATE not DELETE', () => {
    const member = read('workspaces/workspace-member-service.ts');
    expect(member).not.toMatch(/DELETE FROM workspace_members/);
    expect(member).toMatch(/status = 'removed'/);
  });
});

describe('prepared statements only', () => {
  const srcs = [
    read('workspaces/workspace-service.ts'),
    read('workspaces/workspace-invitation-service.ts'),
    read('workspaces/workspace-member-service.ts'),
    read('workspaces/workspace-slug.ts'),
    read('workspaces/workspace-idempotency.ts'),
  ].join('\n');
  it('no string interpolation in SQL', () => {
    // Naive but effective check: no template literal containing ${} inside
    // a db.prepare() call body.
    const matches = srcs.matchAll(/db\.prepare\(`[^`]*\$\{[^}]+\}[^`]*`\)/g);
    expect([...matches]).toEqual([]);
  });
});
