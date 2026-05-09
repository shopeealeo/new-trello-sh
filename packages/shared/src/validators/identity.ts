// packages/shared/src/validators/identity.ts

import {
  ACCESS_SCOPES,
  MEMBER_STATUSES,
  USER_STATUSES,
  WORKSPACE_ROLES,
} from '../enums.js';
import {
  assertEmail,
  assertInEnum,
  assertString,
  assertUnixMillis,
  assertUuid,
  normalizeEmail,
  ValidationError,
} from './common.js';

export interface CreateUserInput {
  id: string;
  firebase_uid: string;
  email: string;
  display_name?: string | null;
  photo_url?: string | null;
}

export function validateCreateUserInput(input: unknown): CreateUserInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data user tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertString(obj.firebase_uid, 'firebase_uid', { min: 1, max: 128 });
  assertEmail(obj.email, 'email');
  if (obj.display_name !== undefined && obj.display_name !== null) {
    assertString(obj.display_name, 'display_name', { max: 200 });
  }
  if (obj.photo_url !== undefined && obj.photo_url !== null) {
    assertString(obj.photo_url, 'photo_url', { max: 1024 });
  }
  return {
    id: obj.id as string,
    firebase_uid: obj.firebase_uid as string,
    email: normalizeEmail(obj.email as string),
    display_name:
      (obj.display_name as string | null | undefined) ?? null,
    photo_url: (obj.photo_url as string | null | undefined) ?? null,
  };
}

export interface UpdateWorkspaceMemberInput {
  role: (typeof WORKSPACE_ROLES)[number];
  access_scope: (typeof ACCESS_SCOPES)[number];
  status: (typeof MEMBER_STATUSES)[number];
}

export function validateUpdateWorkspaceMemberInput(
  input: unknown,
): UpdateWorkspaceMemberInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data anggota tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertInEnum(obj.role, WORKSPACE_ROLES, 'role');
  assertInEnum(obj.access_scope, ACCESS_SCOPES, 'access_scope');
  assertInEnum(obj.status, MEMBER_STATUSES, 'status');

  // Business invariant: limited_guest MUST pair with assigned_boards_only.
  // This mirrors the CHECK constraint in the D1 schema.
  if (obj.role === 'limited_guest' && obj.access_scope !== 'assigned_boards_only') {
    throw new ValidationError(
      'Tamu Terbatas hanya bisa memiliki cakupan akses Hanya Papan yang Diberikan.',
      'access_scope',
    );
  }
  return {
    role: obj.role as (typeof WORKSPACE_ROLES)[number],
    access_scope: obj.access_scope as (typeof ACCESS_SCOPES)[number],
    status: obj.status as (typeof MEMBER_STATUSES)[number],
  };
}

export function validateUserStatus(value: unknown): (typeof USER_STATUSES)[number] {
  assertInEnum(value, USER_STATUSES, 'status');
  return value as (typeof USER_STATUSES)[number];
}

export function validateCreateWorkspaceInput(input: unknown): {
  id: string;
  name: string;
  description: string | null;
  created_at: number;
} {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data ruang kerja tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertString(obj.name, 'name', { min: 2, max: 80 });
  if (obj.description !== undefined && obj.description !== null) {
    assertString(obj.description, 'description', { max: 500 });
  }
  assertUnixMillis(obj.created_at, 'created_at');
  return {
    id: obj.id as string,
    name: (obj.name as string).trim(),
    description:
      (obj.description as string | null | undefined)?.toString().trim() ?? null,
    created_at: obj.created_at as number,
  };
}
