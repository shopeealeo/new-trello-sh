// packages/shared/src/validators/kanban.ts
//
// Validator untuk endpoint List + Card (Tahap 11). Hand-rolled (konsisten
// dengan Tahap 4–10, belum migrasi ke zod). Setiap helper memastikan:
//   - mutation_id UUID,
//   - expected_revision integer non-negatif,
//   - position string ASCII valid (atau null untuk auto-generate),
//   - priority/status sesuai enum,
//   - due_at opsional berupa unix millis non-negatif.
//
// Kontrak dipakai langsung oleh Worker route layer.

import { CARD_PRIORITIES } from '../enums.js';
import { isValidPosition } from '../position.js';
import {
  assertInEnum,
  assertString,
  assertUuid,
  assertUnixMillis,
  ValidationError,
} from './common.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function assertPositionOrNull(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    throw new ValidationError(`${field} harus berupa string posisi yang valid.`, field);
  }
  if (!isValidPosition(value)) {
    throw new ValidationError(`${field} mengandung karakter yang tidak diizinkan.`, field);
  }
  return value;
}

function assertExpectedRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ValidationError('expected_revision harus integer non-negatif.', 'expected_revision');
  }
  return value;
}

function assertOptionalDueAt(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  assertUnixMillis(value, 'due_at');
  return value;
}

function assertOptionalPriority(value: unknown): 'low' | 'normal' | 'high' | 'urgent' | null {
  if (value === undefined || value === null) return null;
  assertInEnum(value, CARD_PRIORITIES, 'priority');
  return value as 'low' | 'normal' | 'high' | 'urgent';
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export interface CreateListRequestInput {
  id: string;
  mutation_id: string;
  name: string;
  position: string | null;
}

export function validateCreateListInput(input: unknown): CreateListRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data daftar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.name, 'name', { min: 1, max: 120 });
  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    name: (obj.name as string).trim(),
    position: assertPositionOrNull(obj.position, 'position'),
  };
}

export interface UpdateListRequestInput {
  mutation_id: string;
  expected_revision: number;
  name?: string;
  color?: string | null;
}

const LIST_COLOR_VALUES = new Set([
  'green', 'yellow', 'orange', 'red', 'purple',
  'blue', 'teal', 'lime', 'pink', 'gray',
]);

export function validateUpdateListInput(input: unknown): UpdateListRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pembaruan daftar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  const out: UpdateListRequestInput = {
    mutation_id: obj.mutation_id as string,
    expected_revision: assertExpectedRevision(obj.expected_revision),
  };
  if (obj.name !== undefined) {
    assertString(obj.name, 'name', { min: 1, max: 120 });
    out.name = (obj.name as string).trim();
  }
  if (obj.color !== undefined) {
    if (obj.color === null) {
      out.color = null;
    } else if (typeof obj.color === 'string' && LIST_COLOR_VALUES.has(obj.color)) {
      out.color = obj.color;
    } else {
      throw new ValidationError('color tidak valid.', 'color');
    }
  }
  if (out.name === undefined && out.color === undefined) {
    throw new ValidationError('Minimal satu bidang harus diubah.');
  }
  return out;
}

export interface MoveListRequestInput {
  mutation_id: string;
  expected_revision: number;
  position: string;
  target_board_id: string | null;
}

export function validateMoveListInput(input: unknown): MoveListRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pemindahan daftar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  const expected_revision = assertExpectedRevision(obj.expected_revision);
  const position = assertPositionOrNull(obj.position, 'position');
  if (!position) {
    throw new ValidationError('position wajib diisi.', 'position');
  }
  let target_board_id: string | null = null;
  if (obj.target_board_id !== undefined && obj.target_board_id !== null) {
    assertUuid(obj.target_board_id, 'target_board_id');
    target_board_id = obj.target_board_id as string;
  }
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision,
    position,
    target_board_id,
  };
}

export interface ListLifecycleRequestInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateListLifecycleInput(input: unknown): ListLifecycleRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: assertExpectedRevision(obj.expected_revision),
  };
}

export interface ListPreferenceRequestInput {
  is_collapsed: boolean;
}

export function validateListPreferenceInput(input: unknown): ListPreferenceRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data preferensi daftar tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  if (typeof obj.is_collapsed !== 'boolean') {
    throw new ValidationError('is_collapsed harus boolean.', 'is_collapsed');
  }
  return { is_collapsed: obj.is_collapsed };
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export interface CreateCardRequestInput {
  id: string;
  mutation_id: string;
  title: string;
  description: string | null;
  position: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent' | null;
  due_at: number | null;
}

export function validateCreateCardInput(input: unknown): CreateCardRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data kartu tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.title, 'title', { min: 1, max: 200 });
  let description: string | null = null;
  if (obj.description !== undefined && obj.description !== null) {
    assertString(obj.description, 'description', { max: 10_000 });
    description = (obj.description as string).trim();
  }
  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    title: (obj.title as string).trim(),
    description,
    position: assertPositionOrNull(obj.position, 'position'),
    priority: assertOptionalPriority(obj.priority),
    due_at: assertOptionalDueAt(obj.due_at),
  };
}

export interface UpdateCardRequestInput {
  mutation_id: string;
  expected_revision: number;
  title?: string;
  description?: string | null;
  priority?: 'low' | 'normal' | 'high' | 'urgent' | null;
  due_at?: number | null;
  cover_attachment_id?: string | null;
}

export function validateUpdateCardInput(input: unknown): UpdateCardRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pembaruan kartu tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  const out: UpdateCardRequestInput = {
    mutation_id: obj.mutation_id as string,
    expected_revision: assertExpectedRevision(obj.expected_revision),
  };
  if (obj.title !== undefined) {
    assertString(obj.title, 'title', { min: 1, max: 200 });
    out.title = (obj.title as string).trim();
  }
  if (obj.description !== undefined) {
    if (obj.description !== null) {
      assertString(obj.description, 'description', { max: 10_000 });
    }
    out.description =
      obj.description === null ? null : (obj.description as string).trim();
  }
  if (obj.priority !== undefined) {
    out.priority = assertOptionalPriority(obj.priority);
  }
  if (obj.due_at !== undefined) {
    out.due_at = assertOptionalDueAt(obj.due_at);
  }
  if (obj.cover_attachment_id !== undefined) {
    if (obj.cover_attachment_id === null) {
      out.cover_attachment_id = null;
    } else {
      assertUuid(obj.cover_attachment_id, 'cover_attachment_id');
      out.cover_attachment_id = obj.cover_attachment_id as string;
    }
  }
  if (
    out.title === undefined &&
    out.description === undefined &&
    out.priority === undefined &&
    out.due_at === undefined &&
    out.cover_attachment_id === undefined
  ) {
    throw new ValidationError('Minimal satu bidang harus diubah.');
  }
  return out;
}

export interface MoveCardRequestInput {
  mutation_id: string;
  expected_revision: number;
  target_list_id: string;
  position: string;
  target_board_id?: string | null;
}

export function validateMoveCardInput(input: unknown): MoveCardRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pemindahan kartu tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  assertUuid(obj.target_list_id, 'target_list_id');
  const position = assertPositionOrNull(obj.position, 'position');
  if (!position) {
    throw new ValidationError('position wajib diisi.', 'position');
  }
  // target_board_id opsional — untuk cross-board move
  const targetBoardId = obj.target_board_id != null
    ? (assertUuid(obj.target_board_id, 'target_board_id'), obj.target_board_id as string)
    : null;
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: assertExpectedRevision(obj.expected_revision),
    target_list_id: obj.target_list_id as string,
    position,
    target_board_id: targetBoardId,
  };
}

export interface CardLifecycleRequestInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateCardLifecycleInput(input: unknown): CardLifecycleRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: assertExpectedRevision(obj.expected_revision),
  };
}
