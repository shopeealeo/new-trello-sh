// packages/shared/src/validators/invitation.ts

import {
  ACCESS_SCOPES,
  BOARD_ROLES,
  WORKSPACE_ROLES,
} from '../enums.js';
import {
  assertEmail,
  assertInEnum,
  assertUnixMillis,
  assertUuid,
  normalizeEmail,
  ValidationError,
} from './common.js';

const WORKSPACE_INVITE_ROLES = WORKSPACE_ROLES.filter(
  (r) => r !== 'owner',
) as Array<(typeof WORKSPACE_ROLES)[number]>;

export interface WorkspaceInvitationInput {
  id: string;
  workspace_id: string;
  email: string;
  role: (typeof WORKSPACE_INVITE_ROLES)[number];
  access_scope: (typeof ACCESS_SCOPES)[number];
  expires_at: number;
  token_hash: string;
}

export function validateWorkspaceInvitationInput(
  input: unknown,
): WorkspaceInvitationInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data undangan ruang kerja tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  assertEmail(obj.email, 'email');
  assertInEnum(obj.role, WORKSPACE_INVITE_ROLES, 'role');
  assertInEnum(obj.access_scope, ACCESS_SCOPES, 'access_scope');
  assertUnixMillis(obj.expires_at, 'expires_at');

  // Mirror the D1 CHECK on workspace_invitations.
  if (obj.role === 'limited_guest' && obj.access_scope !== 'assigned_boards_only') {
    throw new ValidationError(
      'Tamu Terbatas hanya bisa memiliki cakupan akses Hanya Papan yang Diberikan.',
      'access_scope',
    );
  }

  if (typeof obj.token_hash !== 'string' || obj.token_hash.length < 32) {
    throw new ValidationError(
      'token_hash tidak valid.',
      'token_hash',
    );
  }

  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    email: normalizeEmail(obj.email as string),
    role: obj.role as (typeof WORKSPACE_INVITE_ROLES)[number],
    access_scope: obj.access_scope as (typeof ACCESS_SCOPES)[number],
    expires_at: obj.expires_at as number,
    token_hash: obj.token_hash,
  };
}

export interface BoardInvitationInput {
  id: string;
  workspace_id: string;
  board_id: string;
  email: string;
  role: (typeof BOARD_ROLES)[number];
  permissions_json: string | null;
  expires_at: number;
  token_hash: string;
}

export function validateBoardInvitationInput(
  input: unknown,
): BoardInvitationInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data undangan papan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  assertUuid(obj.board_id, 'board_id');
  assertEmail(obj.email, 'email');
  assertInEnum(obj.role, BOARD_ROLES, 'role');
  assertUnixMillis(obj.expires_at, 'expires_at');

  if (typeof obj.token_hash !== 'string' || obj.token_hash.length < 32) {
    throw new ValidationError('token_hash tidak valid.', 'token_hash');
  }

  // permissions_json is optional; if present, must be valid JSON shaped
  // as { [permission_key: string]: 'allow' | 'deny' }.
  let permissionsJson: string | null = null;
  if (obj.permissions_json !== undefined && obj.permissions_json !== null) {
    if (typeof obj.permissions_json !== 'string') {
      throw new ValidationError(
        'permissions_json harus berupa string JSON.',
        'permissions_json',
      );
    }
    try {
      const parsed = JSON.parse(obj.permissions_json);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error();
      }
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof key !== 'string' || (value !== 'allow' && value !== 'deny')) {
          throw new Error();
        }
      }
      permissionsJson = obj.permissions_json;
    } catch {
      throw new ValidationError(
        'permissions_json tidak valid. Harus berupa objek dengan nilai "allow" atau "deny".',
        'permissions_json',
      );
    }
  }

  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    board_id: obj.board_id as string,
    email: normalizeEmail(obj.email as string),
    role: obj.role as (typeof BOARD_ROLES)[number],
    permissions_json: permissionsJson,
    expires_at: obj.expires_at as number,
    token_hash: obj.token_hash,
  };
}
