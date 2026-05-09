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


// ---------------------------------------------------------------------------
// Workspace CRUD additions (Tahap 7)
// ---------------------------------------------------------------------------

export interface CreateWorkspaceRequestInput {
  id: string;
  mutation_id: string;
  name: string;
  description: string | null;
}

export function validateCreateWorkspaceRequest(
  input: unknown,
): CreateWorkspaceRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data ruang kerja tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.name, 'name', { min: 2, max: 80 });
  if (obj.description !== undefined && obj.description !== null) {
    assertString(obj.description, 'description', { max: 500 });
  }
  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    name: (obj.name as string).trim(),
    description:
      (obj.description as string | null | undefined)?.toString().trim() ?? null,
  };
}

export interface UpdateWorkspaceRequestInput {
  mutation_id: string;
  name?: string;
  description?: string | null;
  expected_revision: number;
}

export function validateUpdateWorkspaceRequest(
  input: unknown,
): UpdateWorkspaceRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pembaruan ruang kerja tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (typeof obj.expected_revision !== 'number' || !Number.isInteger(obj.expected_revision)) {
    throw new ValidationError('expected_revision harus integer.', 'expected_revision');
  }
  const out: UpdateWorkspaceRequestInput = {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision,
  };
  if (obj.name !== undefined) {
    assertString(obj.name, 'name', { min: 2, max: 80 });
    out.name = (obj.name as string).trim();
  }
  if (obj.description !== undefined) {
    if (obj.description !== null) {
      assertString(obj.description, 'description', { max: 500 });
    }
    out.description =
      obj.description === null ? null : (obj.description as string).trim();
  }
  if (out.name === undefined && out.description === undefined) {
    throw new ValidationError('Minimal satu bidang harus diubah.');
  }
  return out;
}

export interface WorkspaceLifecycleInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateWorkspaceLifecycleInput(
  input: unknown,
): WorkspaceLifecycleInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (typeof obj.expected_revision !== 'number' || !Number.isInteger(obj.expected_revision)) {
    throw new ValidationError('expected_revision harus integer.', 'expected_revision');
  }
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision,
  };
}

export interface CreateWorkspaceInvitationRequestInput {
  id: string;
  mutation_id: string;
  email: string;
  role: 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest';
  access_scope: (typeof ACCESS_SCOPES)[number];
  expires_in_days?: number;
}

const INVITE_ROLES = ['admin', 'manager', 'member', 'viewer', 'limited_guest'] as const;

export function validateCreateWorkspaceInvitationRequest(
  input: unknown,
): CreateWorkspaceInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data undangan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertEmail(obj.email, 'email');
  assertInEnum(obj.role, INVITE_ROLES, 'role');
  assertInEnum(obj.access_scope, ACCESS_SCOPES, 'access_scope');

  if (obj.role === 'limited_guest' && obj.access_scope !== 'assigned_boards_only') {
    throw new ValidationError(
      'Tamu Terbatas hanya bisa memiliki cakupan akses Hanya Papan yang Diberikan.',
      'access_scope',
    );
  }

  let expires_in_days = 7;
  if (obj.expires_in_days !== undefined) {
    if (
      typeof obj.expires_in_days !== 'number' ||
      !Number.isInteger(obj.expires_in_days) ||
      obj.expires_in_days < 1 ||
      obj.expires_in_days > 90
    ) {
      throw new ValidationError(
        'expires_in_days harus integer antara 1 dan 90.',
        'expires_in_days',
      );
    }
    expires_in_days = obj.expires_in_days;
  }

  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    email: normalizeEmail(obj.email as string),
    role: obj.role as CreateWorkspaceInvitationRequestInput['role'],
    access_scope: obj.access_scope as (typeof ACCESS_SCOPES)[number],
    expires_in_days,
  };
}

export interface RevokeInvitationRequestInput {
  mutation_id: string;
}

export function validateRevokeInvitationRequest(
  input: unknown,
): RevokeInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

export interface AcceptInvitationRequestInput {
  mutation_id: string;
}

export function validateAcceptInvitationRequest(
  input: unknown,
): AcceptInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

export interface UpdateWorkspaceMemberRequestInput {
  mutation_id: string;
  role: (typeof WORKSPACE_ROLES)[number];
  access_scope: (typeof ACCESS_SCOPES)[number];
}

export function validateUpdateWorkspaceMemberRequest(
  input: unknown,
): UpdateWorkspaceMemberRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data anggota tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  assertInEnum(obj.role, WORKSPACE_ROLES, 'role');
  assertInEnum(obj.access_scope, ACCESS_SCOPES, 'access_scope');
  if (obj.role === 'limited_guest' && obj.access_scope !== 'assigned_boards_only') {
    throw new ValidationError(
      'Tamu Terbatas hanya bisa memiliki cakupan akses Hanya Papan yang Diberikan.',
      'access_scope',
    );
  }
  return {
    mutation_id: obj.mutation_id as string,
    role: obj.role as (typeof WORKSPACE_ROLES)[number],
    access_scope: obj.access_scope as (typeof ACCESS_SCOPES)[number],
  };
}

export interface RemoveWorkspaceMemberRequestInput {
  mutation_id: string;
}

export function validateRemoveWorkspaceMemberRequest(
  input: unknown,
): RemoveWorkspaceMemberRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}
