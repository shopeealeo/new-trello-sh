// packages/shared/src/validators/permission.ts

import { PERMISSION_EFFECTS } from '../enums.js';
import { isPermissionKey, type PermissionKey } from '../permissions.js';
import {
  assertInEnum,
  assertUuid,
  ValidationError,
} from './common.js';

export interface PermissionOverrideInput {
  id: string;
  scope_id: string;            // workspace_id or board_id
  user_id: string;
  permission_key: PermissionKey;
  effect: 'allow' | 'deny';
  reason: string | null;
}

export function validatePermissionOverrideInput(
  input: unknown,
): PermissionOverrideInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data override izin tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.scope_id, 'scope_id');
  assertUuid(obj.user_id, 'user_id');

  if (typeof obj.permission_key !== 'string' || !isPermissionKey(obj.permission_key)) {
    throw new ValidationError(
      'permission_key tidak dikenal.',
      'permission_key',
    );
  }
  assertInEnum(obj.effect, PERMISSION_EFFECTS, 'effect');

  const reason =
    typeof obj.reason === 'string' ? obj.reason.slice(0, 500) : null;

  return {
    id: obj.id as string,
    scope_id: obj.scope_id as string,
    user_id: obj.user_id as string,
    permission_key: obj.permission_key,
    effect: obj.effect as 'allow' | 'deny',
    reason,
  };
}
