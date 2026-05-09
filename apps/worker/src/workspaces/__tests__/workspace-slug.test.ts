// apps/worker/src/workspaces/__tests__/workspace-slug.test.ts

import { describe, expect, it } from 'vitest';
import { slugifyWorkspaceName } from '../workspace-slug.js';

describe('slugifyWorkspaceName', () => {
  it('lowercases and replaces spaces', () => {
    expect(slugifyWorkspaceName('Tim Desain Utama')).toBe('tim-desain-utama');
  });

  it('strips unsafe characters', () => {
    expect(slugifyWorkspaceName('R&D / Special!')).toBe('rd-special');
  });

  it('collapses consecutive spaces/hyphens', () => {
    expect(slugifyWorkspaceName('  Rapat  --  Mingguan  ')).toBe('rapat-mingguan');
  });

  it('falls back when stripped to empty', () => {
    expect(slugifyWorkspaceName('!!!')).toBe('ruang-kerja');
    expect(slugifyWorkspaceName('   ')).toBe('ruang-kerja');
  });

  it('caps length at 64', () => {
    const name = 'a'.repeat(200);
    expect(slugifyWorkspaceName(name).length).toBeLessThanOrEqual(64);
  });
});
