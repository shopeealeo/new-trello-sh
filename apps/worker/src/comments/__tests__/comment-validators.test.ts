// apps/worker/src/comments/__tests__/comment-validators.test.ts

import { describe, expect, it } from 'vitest';
import {
  validateCreateCommentInput,
  validateDeleteCommentInput,
  validateUpdateCommentInput,
  ValidationError,
} from '@new-trello/shared';

const UUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('validateCreateCommentInput', () => {
  it('menerima payload valid', () => {
    const out = validateCreateCommentInput({
      id: UUID_A,
      mutation_id: UUID_B,
      body: ' Halo ',
    });
    expect(out.body).toBe('Halo');
    expect(out.visibility_scope).toBe('board_members');
  });

  it('menolak body kosong', () => {
    expect(() =>
      validateCreateCommentInput({
        id: UUID_A,
        mutation_id: UUID_B,
        body: '',
      }),
    ).toThrow(ValidationError);
  });

  it('menolak visibility_scope tidak dikenal', () => {
    expect(() =>
      validateCreateCommentInput({
        id: UUID_A,
        mutation_id: UUID_B,
        body: 'Halo',
        visibility_scope: 'public',
      }),
    ).toThrow(ValidationError);
  });

  it('menolak body terlalu panjang', () => {
    expect(() =>
      validateCreateCommentInput({
        id: UUID_A,
        mutation_id: UUID_B,
        body: 'a'.repeat(6000),
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateUpdateCommentInput', () => {
  it('menerima payload valid', () => {
    const out = validateUpdateCommentInput({
      mutation_id: UUID_B,
      expected_revision: 1,
      body: 'Revisi',
    });
    expect(out.body).toBe('Revisi');
    expect(out.expected_revision).toBe(1);
  });

  it('menolak expected_revision negatif', () => {
    expect(() =>
      validateUpdateCommentInput({
        mutation_id: UUID_B,
        expected_revision: -1,
        body: 'x',
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateDeleteCommentInput', () => {
  it('menerima payload valid', () => {
    const out = validateDeleteCommentInput({
      mutation_id: UUID_B,
      expected_revision: 2,
    });
    expect(out.mutation_id).toBe(UUID_B);
    expect(out.expected_revision).toBe(2);
  });

  it('menolak mutation_id invalid', () => {
    expect(() =>
      validateDeleteCommentInput({
        mutation_id: 'not-a-uuid',
        expected_revision: 1,
      }),
    ).toThrow(ValidationError);
  });
});
