// packages/shared/src/validators/lifecycle.ts

import {
  BACKUP_STATUSES,
  DATA_RETENTION_MODES,
  PURGE_STATUSES,
} from '../enums.js';
import {
  assertInEnum,
  assertRetentionMonth,
  assertUuid,
  ValidationError,
} from './common.js';

export interface BackupRunStatusInput {
  backup_run_id: string;
  target_month: string;
  status: (typeof BACKUP_STATUSES)[number];
}

export function validateBackupRunStatusInput(
  input: unknown,
): BackupRunStatusInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data status backup tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.backup_run_id, 'backup_run_id');
  assertRetentionMonth(obj.target_month, 'target_month');
  assertInEnum(obj.status, BACKUP_STATUSES, 'status');
  return {
    backup_run_id: obj.backup_run_id as string,
    target_month: obj.target_month as string,
    status: obj.status as (typeof BACKUP_STATUSES)[number],
  };
}

export interface PurgeRunStatusInput {
  purge_run_id: string;
  target_month: string;
  status: (typeof PURGE_STATUSES)[number];
}

export function validatePurgeRunStatusInput(
  input: unknown,
): PurgeRunStatusInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data status purge tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.purge_run_id, 'purge_run_id');
  assertRetentionMonth(obj.target_month, 'target_month');
  assertInEnum(obj.status, PURGE_STATUSES, 'status');
  return {
    purge_run_id: obj.purge_run_id as string,
    target_month: obj.target_month as string,
    status: obj.status as (typeof PURGE_STATUSES)[number],
  };
}

/** Validates a DATA_RETENTION_MODE env value. Throws if unknown. */
export function validateRetentionMode(
  value: unknown,
): (typeof DATA_RETENTION_MODES)[number] {
  assertInEnum(value, DATA_RETENTION_MODES, 'DATA_RETENTION_MODE');
  // Extra safety: production default must be safe_current_state. If someone
  // sets strict_three_months, upstream callers should gate it behind explicit
  // operator approval (documented in docs/tahap-4-d1-database-schema.md).
  return value as (typeof DATA_RETENTION_MODES)[number];
}
