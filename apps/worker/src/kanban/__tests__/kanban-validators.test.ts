// apps/worker/src/kanban/__tests__/kanban-validators.test.ts
//
// Unit tests untuk validator kanban (tidak butuh D1).

import { describe, expect, it } from 'vitest';
import {
  validateCardLifecycleInput,
  validateCreateCardInput,
  validateCreateListInput,
  validateListLifecycleInput,
  validateListPreferenceInput,
  validateMoveCardInput,
  validateMoveListInput,
  validateUpdateCardInput,
  validateUpdateListInput,
  ValidationError,
} from '@new-trello/shared';

const UUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('kanban validators - lists', () => {
  it('validateCreateListInput menerima payload valid', () => {
    const out = validateCreateListInput({
      id: UUID_A,
      mutation_id: UUID_B,
      name: '  Daftar  ',
      position: null,
    });
    expect(out.name).toBe('Daftar');
    expect(out.position).toBeNull();
  });

  it('validateCreateListInput menolak name kosong', () => {
    expect(() =>
      validateCreateListInput({
        id: UUID_A,
        mutation_id: UUID_B,
        name: '',
      }),
    ).toThrow(ValidationError);
  });

  it('validateUpdateListInput wajib memiliki perubahan', () => {
    expect(() =>
      validateUpdateListInput({
        mutation_id: UUID_B,
        expected_revision: 1,
      }),
    ).toThrow(ValidationError);
  });

  it('validateMoveListInput butuh position', () => {
    expect(() =>
      validateMoveListInput({
        mutation_id: UUID_B,
        expected_revision: 1,
      }),
    ).toThrow(ValidationError);
  });

  it('validateListLifecycleInput menerima mutation_id + expected_revision', () => {
    const out = validateListLifecycleInput({
      mutation_id: UUID_B,
      expected_revision: 2,
    });
    expect(out.expected_revision).toBe(2);
  });

  it('validateListPreferenceInput menolak non-boolean', () => {
    expect(() => validateListPreferenceInput({ is_collapsed: 'true' })).toThrow(
      ValidationError,
    );
  });
});

describe('kanban validators - cards', () => {
  it('validateCreateCardInput menerima payload minimal', () => {
    const out = validateCreateCardInput({
      id: UUID_A,
      mutation_id: UUID_B,
      title: 'Kartu',
    });
    expect(out.title).toBe('Kartu');
    expect(out.priority).toBeNull();
    expect(out.due_at).toBeNull();
  });

  it('validateCreateCardInput menolak title kosong', () => {
    expect(() =>
      validateCreateCardInput({
        id: UUID_A,
        mutation_id: UUID_B,
        title: '',
      }),
    ).toThrow(ValidationError);
  });

  it('validateUpdateCardInput tanpa perubahan ditolak', () => {
    expect(() =>
      validateUpdateCardInput({
        mutation_id: UUID_B,
        expected_revision: 0,
      }),
    ).toThrow(ValidationError);
  });

  it('validateMoveCardInput butuh target_list_id dan position', () => {
    expect(() =>
      validateMoveCardInput({
        mutation_id: UUID_B,
        expected_revision: 0,
      }),
    ).toThrow(ValidationError);
  });

  it('validateCardLifecycleInput menerima mutation_id + expected_revision', () => {
    const out = validateCardLifecycleInput({
      mutation_id: UUID_B,
      expected_revision: 1,
    });
    expect(out.mutation_id).toBe(UUID_B);
    expect(out.expected_revision).toBe(1);
  });

  it('validateUpdateCardInput menerima priority enum', () => {
    const out = validateUpdateCardInput({
      mutation_id: UUID_B,
      expected_revision: 1,
      priority: 'high',
    });
    expect(out.priority).toBe('high');
  });

  it('validateUpdateCardInput menolak priority tidak dikenal', () => {
    expect(() =>
      validateUpdateCardInput({
        mutation_id: UUID_B,
        expected_revision: 1,
        priority: 'extreme',
      }),
    ).toThrow(ValidationError);
  });
});
