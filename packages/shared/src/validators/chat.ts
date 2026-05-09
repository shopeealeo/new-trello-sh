// packages/shared/src/validators/chat.ts

import {
  CHAT_MESSAGE_SOURCE_TYPES,
  CHAT_MESSAGE_TYPES,
  CHAT_MESSAGE_VISIBILITY_SCOPES,
  CHAT_ROOM_ROLES,
  CHAT_ROOM_TYPES,
  CHAT_ROOM_VISIBILITIES,
  MEMBER_STATUSES,
  PERMISSION_EFFECTS,
} from '../enums.js';
import {
  assertInEnum,
  assertString,
  assertUuid,
  ValidationError,
} from './common.js';
import { CHAT_PERMISSIONS } from '../permissions.js';

export interface CreateChatRoomInput {
  id: string;
  workspace_id: string;
  board_id: string | null;
  name: string;
  slug: string | null;
  description: string | null;
  room_type: (typeof CHAT_ROOM_TYPES)[number];
  visibility: (typeof CHAT_ROOM_VISIBILITIES)[number];
}

export function validateCreateChatRoomInput(input: unknown): CreateChatRoomInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data ruang obrolan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  if (obj.board_id !== null && obj.board_id !== undefined) {
    assertUuid(obj.board_id, 'board_id');
  }
  assertString(obj.name, 'name', { min: 1, max: 120 });
  if (obj.slug !== null && obj.slug !== undefined) {
    assertString(obj.slug, 'slug', { min: 1, max: 120 });
  }
  if (obj.description !== null && obj.description !== undefined) {
    assertString(obj.description, 'description', { max: 500 });
  }
  assertInEnum(obj.room_type, CHAT_ROOM_TYPES, 'room_type');
  assertInEnum(obj.visibility, CHAT_ROOM_VISIBILITIES, 'visibility');

  // A board-scoped room must carry board_id.
  if (obj.room_type === 'board' && !obj.board_id) {
    throw new ValidationError(
      'Ruang obrolan tipe papan wajib menyertakan board_id.',
      'board_id',
    );
  }

  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    board_id: (obj.board_id as string | null | undefined) ?? null,
    name: (obj.name as string).trim(),
    slug: ((obj.slug as string | null | undefined) ?? null)?.toString().trim() ?? null,
    description:
      (obj.description as string | null | undefined)?.toString().trim() ?? null,
    room_type: obj.room_type as (typeof CHAT_ROOM_TYPES)[number],
    visibility: obj.visibility as (typeof CHAT_ROOM_VISIBILITIES)[number],
  };
}

export interface CreateChatMessageInput {
  id: string;
  workspace_id: string;
  board_id: string | null;
  room_id: string;
  thread_id: string | null;
  card_id: string | null;
  list_id: string | null;
  sender_id: string | null;
  body: string | null;
  message_type: (typeof CHAT_MESSAGE_TYPES)[number];
  visibility_scope: (typeof CHAT_MESSAGE_VISIBILITY_SCOPES)[number];
  source_type: (typeof CHAT_MESSAGE_SOURCE_TYPES)[number];
  source_id: string | null;
  card_snapshot_json: string | null;
  deep_link_uri: string | null;
}

export function validateCreateChatMessageInput(
  input: unknown,
): CreateChatMessageInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data pesan obrolan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.workspace_id, 'workspace_id');
  if (obj.board_id !== null && obj.board_id !== undefined) {
    assertUuid(obj.board_id, 'board_id');
  }
  assertUuid(obj.room_id, 'room_id');
  if (obj.thread_id !== null && obj.thread_id !== undefined) {
    assertUuid(obj.thread_id, 'thread_id');
  }
  if (obj.card_id !== null && obj.card_id !== undefined) {
    assertUuid(obj.card_id, 'card_id');
  }
  if (obj.list_id !== null && obj.list_id !== undefined) {
    assertUuid(obj.list_id, 'list_id');
  }
  if (obj.sender_id !== null && obj.sender_id !== undefined) {
    assertUuid(obj.sender_id, 'sender_id');
  }
  assertInEnum(obj.message_type, CHAT_MESSAGE_TYPES, 'message_type');
  assertInEnum(
    obj.visibility_scope,
    CHAT_MESSAGE_VISIBILITY_SCOPES,
    'visibility_scope',
  );
  assertInEnum(obj.source_type, CHAT_MESSAGE_SOURCE_TYPES, 'source_type');

  if (obj.body !== null && obj.body !== undefined) {
    assertString(obj.body, 'body', { max: 20_000 });
  }
  if (
    obj.card_snapshot_json !== null &&
    obj.card_snapshot_json !== undefined
  ) {
    assertString(obj.card_snapshot_json, 'card_snapshot_json', {
      min: 2,
      max: 16_000,
    });
    try {
      JSON.parse(obj.card_snapshot_json as string);
    } catch {
      throw new ValidationError(
        'card_snapshot_json bukan JSON valid.',
        'card_snapshot_json',
      );
    }
  }

  return {
    id: obj.id as string,
    workspace_id: obj.workspace_id as string,
    board_id: (obj.board_id as string | null | undefined) ?? null,
    room_id: obj.room_id as string,
    thread_id: (obj.thread_id as string | null | undefined) ?? null,
    card_id: (obj.card_id as string | null | undefined) ?? null,
    list_id: (obj.list_id as string | null | undefined) ?? null,
    sender_id: (obj.sender_id as string | null | undefined) ?? null,
    body: (obj.body as string | null | undefined) ?? null,
    message_type: obj.message_type as (typeof CHAT_MESSAGE_TYPES)[number],
    visibility_scope:
      obj.visibility_scope as (typeof CHAT_MESSAGE_VISIBILITY_SCOPES)[number],
    source_type: obj.source_type as (typeof CHAT_MESSAGE_SOURCE_TYPES)[number],
    source_id: (obj.source_id as string | null | undefined) ?? null,
    card_snapshot_json:
      (obj.card_snapshot_json as string | null | undefined) ?? null,
    deep_link_uri: (obj.deep_link_uri as string | null | undefined) ?? null,
  };
}

export interface UpdateChatRoomMemberInput {
  room_id: string;
  user_id: string;
  role: (typeof CHAT_ROOM_ROLES)[number];
  status: (typeof MEMBER_STATUSES)[number];
}

export function validateUpdateChatRoomMemberInput(
  input: unknown,
): UpdateChatRoomMemberInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data anggota ruang obrolan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.room_id, 'room_id');
  assertUuid(obj.user_id, 'user_id');
  assertInEnum(obj.role, CHAT_ROOM_ROLES, 'role');
  assertInEnum(obj.status, MEMBER_STATUSES, 'status');
  return {
    room_id: obj.room_id as string,
    user_id: obj.user_id as string,
    role: obj.role as (typeof CHAT_ROOM_ROLES)[number],
    status: obj.status as (typeof MEMBER_STATUSES)[number],
  };
}

export interface ChatPermissionOverrideInput {
  id: string;
  room_id: string;
  user_id: string;
  permission_key: string;
  effect: 'allow' | 'deny';
  reason: string | null;
}

export function validateChatPermissionOverrideInput(
  input: unknown,
): ChatPermissionOverrideInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data override izin obrolan tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.room_id, 'room_id');
  assertUuid(obj.user_id, 'user_id');
  assertInEnum(obj.effect, PERMISSION_EFFECTS, 'effect');

  if (typeof obj.permission_key !== 'string') {
    throw new ValidationError('permission_key wajib string.', 'permission_key');
  }
  // Must be a chat room permission key specifically.
  if (!CHAT_PERMISSIONS.includes(obj.permission_key as (typeof CHAT_PERMISSIONS)[number])) {
    throw new ValidationError(
      'permission_key bukan izin ruang obrolan yang dikenal.',
      'permission_key',
    );
  }

  return {
    id: obj.id as string,
    room_id: obj.room_id as string,
    user_id: obj.user_id as string,
    permission_key: obj.permission_key,
    effect: obj.effect as 'allow' | 'deny',
    reason:
      typeof obj.reason === 'string' ? obj.reason.slice(0, 500) : null,
  };
}
