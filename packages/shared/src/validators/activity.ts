// packages/shared/src/validators/activity.ts
//
// Validator query activity log. Worker memakai helper ini agar filter yang
// tidak dikenali tidak bocor menjadi `WHERE` interpolasi.

import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_VISIBILITY_SCOPES,
  type ActivityCategory,
  type ActivityVisibilityScope,
} from '../enums.js';
import { ValidationError } from './common.js';

const ACTIVITY_ENTITY_TYPES = [
  'workspace',
  'board',
  'list',
  'card',
  'comment',
  'attachment',
  'workspace_member',
  'board_member',
  'workspace_invitation',
  'board_invitation',
  'board_permission',
  'user',
  'session',
] as const;

export interface ActivityQueryInput {
  category: ActivityCategory | null;
  entity_type: string | null;
  entity_id: string | null;
  actor_id: string | null;
  q: string | null;
  from: number | null;
  to: number | null;
  limit: number;
  cursor: string | null;
}

function parseIntSafe(
  value: string | null | undefined,
  fallback: number,
): number {
  if (value === null || value === undefined) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

export function validateActivityQuery(
  raw: Record<string, string | undefined>,
  opts: { maxLimit?: number } = {},
): ActivityQueryInput {
  const maxLimit = Math.min(opts.maxLimit ?? 200, 200);

  let category: ActivityCategory | null = null;
  if (raw.category) {
    if (!(ACTIVITY_CATEGORIES as readonly string[]).includes(raw.category)) {
      throw new ValidationError('Kategori aktivitas tidak dikenal.', 'category');
    }
    category = raw.category as ActivityCategory;
  }

  let entity_type: string | null = null;
  if (raw.entity_type) {
    if (!(ACTIVITY_ENTITY_TYPES as readonly string[]).includes(raw.entity_type)) {
      throw new ValidationError(
        'entity_type aktivitas tidak dikenal.',
        'entity_type',
      );
    }
    entity_type = raw.entity_type;
  }

  let entity_id: string | null = null;
  if (raw.entity_id) {
    if (raw.entity_id.length < 8 || raw.entity_id.length > 64) {
      throw new ValidationError('entity_id tidak valid.', 'entity_id');
    }
    entity_id = raw.entity_id;
  }

  let actor_id: string | null = null;
  if (raw.actor_id) {
    if (raw.actor_id.length < 8 || raw.actor_id.length > 64) {
      throw new ValidationError('actor_id tidak valid.', 'actor_id');
    }
    actor_id = raw.actor_id;
  }

  let q: string | null = null;
  if (raw.q) {
    const trimmed = raw.q.trim();
    if (trimmed.length > 200) {
      throw new ValidationError('Kata kunci pencarian terlalu panjang.', 'q');
    }
    if (trimmed.length > 0) q = trimmed;
  }

  let from: number | null = null;
  if (raw.from) {
    const n = Number.parseInt(raw.from, 10);
    if (!Number.isFinite(n) || n < 0) {
      throw new ValidationError('from harus unix millis.', 'from');
    }
    from = n;
  }
  let to: number | null = null;
  if (raw.to) {
    const n = Number.parseInt(raw.to, 10);
    if (!Number.isFinite(n) || n < 0) {
      throw new ValidationError('to harus unix millis.', 'to');
    }
    to = n;
  }
  if (from !== null && to !== null && from > to) {
    throw new ValidationError('Rentang tanggal tidak valid.', 'from');
  }

  const limit = Math.min(
    Math.max(parseIntSafe(raw.limit, 50), 1),
    maxLimit,
  );

  let cursor: string | null = null;
  if (raw.cursor) {
    if (raw.cursor.length > 256) {
      throw new ValidationError('cursor tidak valid.', 'cursor');
    }
    cursor = raw.cursor;
  }

  return {
    category,
    entity_type,
    entity_id,
    actor_id,
    q,
    from,
    to,
    limit,
    cursor,
  };
}

export function isActivityVisibilityScope(
  value: string,
): value is ActivityVisibilityScope {
  return (ACTIVITY_VISIBILITY_SCOPES as readonly string[]).includes(value);
}
