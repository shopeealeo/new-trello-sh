// apps/worker/src/boards/__tests__/board-routes-static.test.ts

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function read(relPath: string): string {
  return readFileSync(resolve(__dirname, '..', '..', relPath), 'utf-8');
}

describe('POST /workspaces/:id/boards policy', () => {
  const routes = read('routes/boards.ts');

  it('uses requirePermission workspace.create_board', () => {
    expect(routes).toMatch(/requirePermission\(\s*['"]workspace\.create_board['"]/);
  });

  it('has Bahasa Indonesia detail lookup failure message', () => {
    expect(routes).toMatch(/Papan tidak ditemukan atau Anda tidak memiliki akses\./);
  });
});

describe('board services write activity log + outbox', () => {
  const files = [
    'board-service.ts',
    'board-invitation-service.ts',
    'board-member-service.ts',
    'board-permission-service.ts',
  ];
  for (const rel of files) {
    it(`${rel} writes activity log and outbox`, () => {
      const src = readFileSync(resolve(__dirname, '..', rel), 'utf-8');
      expect(src).toMatch(/buildActivityLogInsert/);
      expect(src).toMatch(/buildRealtimeOutboxInsert/);
    });
  }
});

describe('board routes use idempotency', () => {
  const files = [
    'routes/boards.ts',
    'routes/board-invitations.ts',
    'routes/board-members.ts',
    'routes/board-permissions.ts',
  ];
  for (const f of files) {
    it(`${f} uses beginIdempotentMutation`, () => {
      const src = read(f);
      expect(src).toMatch(/beginIdempotentMutation/);
      expect(src).toMatch(/completeIdempotentMutation/);
    });
  }
});

describe('board Bahasa Indonesia error messages', () => {
  const srcs = [
    read('routes/boards.ts'),
    read('routes/board-invitations.ts'),
    read('routes/board-members.ts'),
    read('routes/board-permissions.ts'),
    read('boards/board-service.ts'),
    read('boards/board-invitation-service.ts'),
    read('boards/board-member-service.ts'),
    read('boards/board-permission-service.ts'),
  ].join('\n');
  const expected = [
    'Papan tidak ditemukan atau Anda tidak memiliki akses.',
    'Papan sudah diperbarui oleh pengguna lain.',
    'User ini sudah menjadi anggota papan.',
    'Undangan papan berhasil dibuat.',
    'Undangan papan berhasil dicabut.',
    'Undangan papan tidak ditemukan.',
    'Undangan papan sudah kedaluwarsa.',
    'Undangan papan sudah dicabut.',
    'Email login tidak cocok dengan email undangan.',
    'Izin tidak valid untuk konteks papan.',
    'Override izin berhasil dihapus.',
    'Papan berhasil diarsipkan.',
    'Papan berhasil dipulihkan.',
    'Papan berhasil dihapus.',
    'Anggota berhasil dihapus dari papan.',
    'Papan tidak ditemukan atau sudah tidak aktif.',
  ];
  for (const phrase of expected) {
    it(`has "${phrase}"`, () => {
      expect(srcs).toContain(phrase);
    });
  }
});

describe('soft delete only + prepared statements', () => {
  const svc = read('boards/board-service.ts');
  const member = read('boards/board-member-service.ts');
  const inv = read('boards/board-invitation-service.ts');
  const perm = read('boards/board-permission-service.ts');

  it('board soft delete does not run DELETE FROM boards', () => {
    expect(svc).not.toMatch(/DELETE FROM boards/);
  });
  it('board_members soft remove uses UPDATE not DELETE', () => {
    expect(member).not.toMatch(/DELETE FROM board_members/);
    expect(member).toMatch(/status = 'removed'/);
  });
  it('board_invitations revoke uses UPDATE not DELETE', () => {
    expect(inv).not.toMatch(/DELETE FROM board_invitations/);
    expect(inv).toMatch(/status = 'revoked'/);
  });
  it('board_permission_overrides revoke uses UPDATE not DELETE', () => {
    expect(perm).not.toMatch(/DELETE FROM board_permission_overrides/);
    expect(perm).toMatch(/revoked_at = \?/);
  });
  it('no SQL string interpolation across board services', () => {
    const combined = [svc, member, inv, perm].join('\n');
    const matches = combined.matchAll(/db\.prepare\(`[^`]*\$\{[^}]+\}[^`]*`\)/g);
    expect([...matches]).toEqual([]);
  });
});

describe('board invitation does not open access to other boards', () => {
  const inv = read('boards/board-invitation-service.ts');
  it('board_members insert uses invitation.board_id only', () => {
    // We only INSERT into board_members with the invitation.board_id bound
    // value — i.e. a single-board grant. Guard against accidentally loading
    // additional board ids.
    expect(inv).toMatch(/INSERT INTO board_members[\s\S]*?\.bind\(\s*boardMembershipId,\s*invitation\.board_id/);
  });
});

describe('permission route validates board-applicable keys', () => {
  const routes = read('routes/board-permissions.ts');
  it('rejects workspace-scope permission keys', () => {
    expect(routes).toMatch(/isBoardApplicablePermission/);
    expect(routes).toMatch(/Izin tidak valid untuk konteks papan\./);
  });
});
