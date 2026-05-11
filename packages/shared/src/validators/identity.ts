// packages/shared/src/validators/identity.ts

import {
  ACCESS_SCOPES,
  BOARD_ROLES,
  BOARD_VISIBILITIES,
  MEMBER_STATUSES,
  PERMISSION_EFFECTS,
  USER_STATUSES,
  WORKSPACE_ROLES,
} from '../enums.js';
import { isPermissionKey, PERMISSION_KEY_SET_EXPANDED } from '../permissions.js';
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


// ---------------------------------------------------------------------------
// Board CRUD additions (Tahap 8)
// ---------------------------------------------------------------------------

export interface CreateBoardRequestInput {
  id: string;
  mutation_id: string;
  name: string;
  description: string | null;
  visibility: (typeof BOARD_VISIBILITIES)[number];
  position: string | null;
}

export function validateCreateBoardRequest(
  input: unknown,
): CreateBoardRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data papan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.name, 'name', { min: 1, max: 120 });
  if (obj.description !== undefined && obj.description !== null) {
    assertString(obj.description, 'description', { max: 500 });
  }
  assertInEnum(obj.visibility, BOARD_VISIBILITIES, 'visibility');
  if (obj.position !== undefined && obj.position !== null) {
    assertString(obj.position, 'position', { min: 1, max: 100 });
  }
  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    name: (obj.name as string).trim(),
    description:
      (obj.description as string | null | undefined)?.toString().trim() ?? null,
    visibility: obj.visibility as (typeof BOARD_VISIBILITIES)[number],
    position: (obj.position as string | null | undefined) ?? null,
  };
}

export const BOARD_BACKGROUND_TYPES = ['color', 'gradient', 'image'] as const;
export type BoardBackgroundType = (typeof BOARD_BACKGROUND_TYPES)[number];

export interface UpdateBoardRequestInput {
  mutation_id: string;
  name?: string;
  description?: string | null;
  visibility?: (typeof BOARD_VISIBILITIES)[number];
  background_type?: BoardBackgroundType | null;
  background_value?: string | null;
  expected_revision: number;
}

/** Hex color: #rrggbb or #rgb */
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Basic URL check for background image */
const URL_RE = /^https?:\/\/.+/;

export function validateUpdateBoardRequest(
  input: unknown,
): UpdateBoardRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pembaruan papan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (typeof obj.expected_revision !== 'number' || !Number.isInteger(obj.expected_revision)) {
    throw new ValidationError('expected_revision harus integer.', 'expected_revision');
  }
  const out: UpdateBoardRequestInput = {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision,
  };
  if (obj.name !== undefined) {
    assertString(obj.name, 'name', { min: 1, max: 120 });
    out.name = (obj.name as string).trim();
  }
  if (obj.description !== undefined) {
    if (obj.description !== null) {
      assertString(obj.description, 'description', { max: 500 });
    }
    out.description =
      obj.description === null ? null : (obj.description as string).trim();
  }
  if (obj.visibility !== undefined) {
    assertInEnum(obj.visibility, BOARD_VISIBILITIES, 'visibility');
    out.visibility = obj.visibility as (typeof BOARD_VISIBILITIES)[number];
  }

  // Background fields: both null = reset, both set = update
  const hasBgType = 'background_type' in obj;
  const hasBgValue = 'background_value' in obj;
  if (hasBgType || hasBgValue) {
    if (obj.background_type === null) {
      // Reset background
      out.background_type = null;
      out.background_value = null;
    } else if (obj.background_type !== undefined) {
      assertInEnum(obj.background_type, BOARD_BACKGROUND_TYPES, 'background_type');
      const bgType = obj.background_type as BoardBackgroundType;
      if (obj.background_value === null || obj.background_value === undefined) {
        throw new ValidationError(
          'background_value wajib diisi jika background_type ditentukan.',
          'background_value',
        );
      }
      assertString(obj.background_value, 'background_value', { min: 1, max: 2048 });
      const bgValue = (obj.background_value as string).trim();

      // Validate value format based on type
      if (bgType === 'color') {
        if (!HEX_COLOR_RE.test(bgValue)) {
          throw new ValidationError(
            'background_value harus berupa kode warna hex yang valid (contoh: #3b82f6).',
            'background_value',
          );
        }
      } else if (bgType === 'image') {
        if (!URL_RE.test(bgValue)) {
          throw new ValidationError(
            'background_value harus berupa URL gambar yang valid.',
            'background_value',
          );
        }
      }
      // gradient: accept any non-empty string (CSS gradient)

      out.background_type = bgType;
      out.background_value = bgValue;
    }
  }

  if (
    out.name === undefined &&
    out.description === undefined &&
    out.visibility === undefined &&
    out.background_type === undefined
  ) {
    throw new ValidationError('Minimal satu bidang harus diubah.');
  }
  return out;
}

export interface BoardLifecycleInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateBoardLifecycleInput(
  input: unknown,
): BoardLifecycleInput {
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

function normalizeInlinePermissionsJson(
  value: unknown,
  field: string,
): string | null {
  if (value === undefined || value === null) return null;
  let obj: Record<string, unknown>;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error();
      }
      obj = parsed as Record<string, unknown>;
    } catch {
      throw new ValidationError(
        `${field} tidak valid. Harus berupa objek JSON dengan nilai "allow" atau "deny".`,
        field,
      );
    }
  } else if (typeof value === 'object' && !Array.isArray(value)) {
    obj = value as Record<string, unknown>;
  } else {
    throw new ValidationError(`${field} tidak valid.`, field);
  }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof k !== 'string' || !isPermissionKey(k)) {
      throw new ValidationError(
        `${field} berisi kunci izin yang tidak dikenal: ${k}.`,
        field,
      );
    }
    if (v !== 'allow' && v !== 'deny') {
      throw new ValidationError(
        `${field} hanya boleh berisi "allow" atau "deny".`,
        field,
      );
    }
  }
  return JSON.stringify(obj);
}

export interface CreateBoardInvitationRequestInput {
  id: string;
  mutation_id: string;
  email: string;
  role: (typeof BOARD_ROLES)[number];
  permissions_json: string | null;
  expires_in_days: number;
}

export function validateCreateBoardInvitationRequest(
  input: unknown,
): CreateBoardInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data undangan papan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertEmail(obj.email, 'email');
  assertInEnum(obj.role, BOARD_ROLES, 'role');

  const permissionsJson = normalizeInlinePermissionsJson(
    obj.permissions_json,
    'permissions_json',
  );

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
    role: obj.role as (typeof BOARD_ROLES)[number],
    permissions_json: permissionsJson,
    expires_in_days,
  };
}

export interface RevokeBoardInvitationRequestInput {
  mutation_id: string;
}

export function validateRevokeBoardInvitationRequest(
  input: unknown,
): RevokeBoardInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

export interface AcceptBoardInvitationRequestInput {
  mutation_id: string;
}

export function validateAcceptBoardInvitationRequest(
  input: unknown,
): AcceptBoardInvitationRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

export interface UpdateBoardMemberRequestInput {
  mutation_id: string;
  role: (typeof BOARD_ROLES)[number];
  permissions_json: string | null;
}

export function validateUpdateBoardMemberRequest(
  input: unknown,
): UpdateBoardMemberRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data anggota papan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  assertInEnum(obj.role, BOARD_ROLES, 'role');
  const permissionsJson = normalizeInlinePermissionsJson(
    obj.permissions_json,
    'permissions_json',
  );
  return {
    mutation_id: obj.mutation_id as string,
    role: obj.role as (typeof BOARD_ROLES)[number],
    permissions_json: permissionsJson,
  };
}

export interface RemoveBoardMemberRequestInput {
  mutation_id: string;
}

export function validateRemoveBoardMemberRequest(
  input: unknown,
): RemoveBoardMemberRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

export interface BoardPermissionOverrideRequestInput {
  mutation_id: string;
  effect: (typeof PERMISSION_EFFECTS)[number];
  reason: string | null;
}

export function validateBoardPermissionOverrideRequest(
  input: unknown,
): BoardPermissionOverrideRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data override izin tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  assertInEnum(obj.effect, PERMISSION_EFFECTS, 'effect');
  let reason: string | null = null;
  if (obj.reason !== undefined && obj.reason !== null) {
    assertString(obj.reason, 'reason', { max: 500 });
    reason = (obj.reason as string).trim().slice(0, 500) || null;
  }
  return {
    mutation_id: obj.mutation_id as string,
    effect: obj.effect as (typeof PERMISSION_EFFECTS)[number],
    reason,
  };
}

export interface DeleteBoardPermissionOverrideRequestInput {
  mutation_id: string;
}

export function validateDeleteBoardPermissionOverrideRequest(
  input: unknown,
): DeleteBoardPermissionOverrideRequestInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  return { mutation_id: obj.mutation_id as string };
}

/** Accepts both workspace-scoped and board-scoped permission keys; board
 *  permission override endpoints should further gate on board-applicable keys
 *  via `isBoardApplicablePermission()` in the Worker. */
export function isBoardApplicablePermission(key: string): boolean {
  // Accept baseline + Tahap 4.1 keys.
  const isKnown = isPermissionKey(key) || PERMISSION_KEY_SET_EXPANDED.has(key);
  if (!isKnown) return false;
  if (key.startsWith('workspace.')) return false;
  if (key.startsWith('backup.') || key.startsWith('purge.') || key.startsWith('system.')) {
    return false;
  }
  return true;
}


// ---------------------------------------------------------------------------
// User profile self-update (Batch: Ubah Profil)
// ---------------------------------------------------------------------------

export interface UpdateOwnProfileInput {
  mutation_id: string;
  display_name: string;
}

export function validateUpdateOwnProfileInput(
  input: unknown,
): UpdateOwnProfileInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data profil tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  assertString(obj.display_name, 'display_name', { min: 1, max: 80 });
  const trimmed = (obj.display_name as string).trim();
  if (trimmed.length < 1) {
    throw new ValidationError('Nama tampilan tidak boleh kosong.', 'display_name');
  }
  return {
    mutation_id: obj.mutation_id as string,
    display_name: trimmed,
  };
}
