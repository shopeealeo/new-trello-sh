// apps/worker/src/permissions/effective-permissions-service.ts
//
// Batch permission evaluation used by the frontend to know which buttons to
// hide. Calls `resolvePermission()` once per permission key over a single
// pre-loaded context so we don't hammer D1.

import type { D1Database } from '@cloudflare/workers-types';
import {
  ALL_PERMISSIONS_EXPANDED,
  type PermissionKeyExpanded,
} from '@new-trello/shared';
import { loadBoardContext } from '../context/board-context.js';
import { loadCardContext } from '../context/card-context.js';
import { loadChatRoomContext } from '../context/chat-room-context.js';
import { loadWorkspaceContext } from '../context/workspace-context.js';
import {
  resolvePermission,
  resolvePermissionScope,
} from './permission-service.js';
import type {
  LoadedPermissionContext,
  PermissionContext,
  PermissionSubject,
} from './permission-types.js';

export interface EffectivePermissionsRequest {
  db: D1Database;
  subject: PermissionSubject;
  context: PermissionContext;
}

export type EffectivePermissionsMap = Record<
  'workspace' | 'board' | 'list' | 'card' | 'comment' | 'attachment' | 'chat' | 'media' | 'system',
  Record<string, boolean>
>;

function emptyMap(): EffectivePermissionsMap {
  return {
    workspace: {},
    board: {},
    list: {},
    card: {},
    comment: {},
    attachment: {},
    chat: {},
    media: {},
    system: {},
  };
}

/**
 * Compute every permission bit for the given context. Permission keys that are
 * outside the provided scope (e.g. `chat.room.view` when no `chat_room_id` is
 * given) are simply omitted to keep the payload small.
 */
export async function getEffectivePermissions(
  params: EffectivePermissionsRequest,
): Promise<EffectivePermissionsMap> {
  const { db, subject, context } = params;

  let loaded: LoadedPermissionContext = {};
  if (context.chat_room_id) {
    loaded = await loadChatRoomContext(db, subject.user_id, context.chat_room_id);
  } else if (context.card_id) {
    loaded = await loadCardContext(db, subject.user_id, context.card_id);
  } else if (context.board_id) {
    loaded = await loadBoardContext(db, subject.user_id, context.board_id);
  } else if (context.workspace_id) {
    loaded = await loadWorkspaceContext(db, subject.user_id, context.workspace_id);
  }

  const map = emptyMap();

  for (const key of ALL_PERMISSIONS_EXPANDED) {
    const scope = resolvePermissionScope(key as PermissionKeyExpanded);

    // Skip permissions that don't apply to the provided context.
    if (scope === 'workspace' && !context.workspace_id && !context.board_id && !context.card_id) continue;
    if (scope === 'chat' && !context.chat_room_id) continue;
    if (
      (scope === 'board' || scope === 'list' || scope === 'card' || scope === 'comment' ||
        scope === 'attachment' || scope === 'media') &&
      !context.board_id && !context.card_id
    ) continue;
    if (scope === 'system') continue;

    const decision = resolvePermission({
      subject,
      permission: key as PermissionKeyExpanded,
      context,
      loaded,
    });
    map[scope][key] = decision.allowed;
  }

  return map;
}
