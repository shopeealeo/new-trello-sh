// packages/shared/src/validators/media.ts
//
// Hand-rolled validators (zod not installed until Tahap 5). Throws
// ValidationError on invalid payloads.

import {
  LABEL_ROUTE_TARGET_TYPES,
  MEDIA_CAPTURE_SESSION_STATUSES,
  MEDIA_DELIVERY_JOB_STATUSES,
  MEDIA_DELIVERY_JOB_TYPES,
  TELEGRAM_TARGET_TYPES,
} from '../enums.js';
import {
  assertInEnum,
  assertString,
  assertUnixMillis,
  assertUuid,
  ValidationError,
} from './common.js';

export interface CreateMediaCaptureSessionInput {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  list_id: string | null;
  user_id: string;
  opened_at: number;
}

export function validateCreateMediaCaptureSessionInput(
  input: unknown,
): CreateMediaCaptureSessionInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data sesi media tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  assertUuid(obj.board_id, 'board_id');
  assertUuid(obj.card_id, 'card_id');
  assertUuid(obj.user_id, 'user_id');
  if (obj.list_id !== null && obj.list_id !== undefined) {
    assertUuid(obj.list_id, 'list_id');
  }
  assertUnixMillis(obj.opened_at, 'opened_at');
  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    board_id: obj.board_id as string,
    card_id: obj.card_id as string,
    list_id: (obj.list_id as string | null | undefined) ?? null,
    user_id: obj.user_id as string,
    opened_at: obj.opened_at as number,
  };
}

export interface FinalizeMediaCaptureSessionInput {
  session_id: string;
  finalized_at: number;
  /** Already serialized JSON. */
  final_snapshot_json: string;
  attachment_ids: string[];
}

export function validateFinalizeMediaCaptureSessionInput(
  input: unknown,
): FinalizeMediaCaptureSessionInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data finalisasi sesi tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.session_id, 'session_id');
  assertUnixMillis(obj.finalized_at, 'finalized_at');
  assertString(obj.final_snapshot_json, 'final_snapshot_json', {
    min: 2,
    max: 64_000,
  });

  if (!Array.isArray(obj.attachment_ids)) {
    throw new ValidationError(
      'attachment_ids harus berupa array.',
      'attachment_ids',
    );
  }
  for (const id of obj.attachment_ids) {
    assertUuid(id, 'attachment_ids[]');
  }

  // Sanity parse the snapshot JSON so callers catch malformed snapshots early.
  try {
    const parsed = JSON.parse(obj.final_snapshot_json as string) as Record<
      string,
      unknown
    >;
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error();
    }
  } catch {
    throw new ValidationError(
      'final_snapshot_json bukan JSON valid.',
      'final_snapshot_json',
    );
  }

  return {
    session_id: obj.session_id as string,
    finalized_at: obj.finalized_at as number,
    final_snapshot_json: obj.final_snapshot_json as string,
    attachment_ids: obj.attachment_ids as string[],
  };
}

export interface CreateTelegramTargetInput {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  target_name: string;
  target_type: (typeof TELEGRAM_TARGET_TYPES)[number];
  chat_id: string;
}

export function validateCreateTelegramTargetInput(
  input: unknown,
): CreateTelegramTargetInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data target Telegram tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  if (obj.workspace_id !== null && obj.workspace_id !== undefined) {
    assertUuid(obj.workspace_id, 'workspace_id');
  }
  if (obj.board_id !== null && obj.board_id !== undefined) {
    assertUuid(obj.board_id, 'board_id');
  }
  assertString(obj.target_name, 'target_name', { min: 1, max: 200 });
  assertInEnum(obj.target_type, TELEGRAM_TARGET_TYPES, 'target_type');
  assertString(obj.chat_id, 'chat_id', { min: 1, max: 64 });

  return {
    id: obj.id as string,
    workspace_id: (obj.workspace_id as string | null | undefined) ?? null,
    board_id: (obj.board_id as string | null | undefined) ?? null,
    target_name: (obj.target_name as string).trim(),
    target_type: obj.target_type as (typeof TELEGRAM_TARGET_TYPES)[number],
    chat_id: (obj.chat_id as string).trim(),
  };
}

export interface CreateLabelRouteInput {
  id: string;
  workspace_id: string;
  board_id: string | null;
  label_id: string;
  route_name: string;
  targets: Array<{
    target_type: (typeof LABEL_ROUTE_TARGET_TYPES)[number];
    target_id: string;
  }>;
}

export function validateCreateLabelRouteInput(
  input: unknown,
): CreateLabelRouteInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data rute label tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  if (obj.board_id !== null && obj.board_id !== undefined) {
    assertUuid(obj.board_id, 'board_id');
  }
  assertUuid(obj.label_id, 'label_id');
  assertString(obj.route_name, 'route_name', { min: 1, max: 120 });

  if (!Array.isArray(obj.targets) || obj.targets.length === 0) {
    throw new ValidationError(
      'Rute harus memiliki minimal satu target.',
      'targets',
    );
  }
  const normalizedTargets: CreateLabelRouteInput['targets'] = [];
  for (const raw of obj.targets) {
    if (typeof raw !== 'object' || raw === null) {
      throw new ValidationError('Setiap target harus berupa objek.', 'targets');
    }
    const t = raw as Record<string, unknown>;
    assertInEnum(t.target_type, LABEL_ROUTE_TARGET_TYPES, 'target_type');
    assertUuid(t.target_id, 'target_id');
    normalizedTargets.push({
      target_type: t.target_type as (typeof LABEL_ROUTE_TARGET_TYPES)[number],
      target_id: t.target_id as string,
    });
  }

  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    board_id: (obj.board_id as string | null | undefined) ?? null,
    label_id: obj.label_id as string,
    route_name: (obj.route_name as string).trim(),
    targets: normalizedTargets,
  };
}

export interface MediaDeliveryJobInput {
  id: string;
  attachment_id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  job_type: (typeof MEDIA_DELIVERY_JOB_TYPES)[number];
  status: (typeof MEDIA_DELIVERY_JOB_STATUSES)[number];
}

export function validateMediaDeliveryJobInput(
  input: unknown,
): MediaDeliveryJobInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data job pengiriman media tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.attachment_id, 'attachment_id');
  assertUuid(obj.workspace_id, 'workspace_id');
  assertUuid(obj.board_id, 'board_id');
  assertUuid(obj.card_id, 'card_id');
  assertInEnum(obj.job_type, MEDIA_DELIVERY_JOB_TYPES, 'job_type');
  assertInEnum(obj.status, MEDIA_DELIVERY_JOB_STATUSES, 'status');

  return {
    id: obj.id as string,
    attachment_id: obj.attachment_id as string,
    workspace_id: obj.workspace_id as string,
    board_id: obj.board_id as string,
    card_id: obj.card_id as string,
    job_type: obj.job_type as (typeof MEDIA_DELIVERY_JOB_TYPES)[number],
    status: obj.status as (typeof MEDIA_DELIVERY_JOB_STATUSES)[number],
  };
}

/** Convenience: accepts anything, returns the canonical enum value, throws on
 *  miss. Useful at read boundaries. */
export function assertMediaCaptureSessionStatus(value: unknown): string {
  assertInEnum(
    value,
    MEDIA_CAPTURE_SESSION_STATUSES,
    'media_capture_session.status',
  );
  return value as string;
}
