// apps/worker/src/boards/__tests__/board-slug.test.ts

import { describe, expect, it } from 'vitest';
import { slugifyBoardName } from '../board-slug.js';

describe('slugifyBoardName', () => {
  it('lowercases and replaces spaces', () => {
    expect(slugifyBoardName('Papan Desain Utama')).toBe('papan-desain-utama');
  });

  it('removes unsafe characters', () => {
    expect(slugifyBoardName('R&D / Special!')).toBe('rd-special');
  });

  it('falls back when stripped to empty', () => {
    expect(slugifyBoardName('!!!')).toBe('papan');
  });

  it('caps length at 64', () => {
    expect(slugifyBoardName('a'.repeat(200)).length).toBeLessThanOrEqual(64);
  });
});
