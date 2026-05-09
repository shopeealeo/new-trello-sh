// apps/worker/src/permissions/permission-service.ts
//
// Pure resolver + orchestrator. `hasPermission()` loads the minimum context it
// needs via context loaders, then delegates to `resolvePermission()` which is
// intentionally pure so it can be unit tested without D1.
//
// Priority order (first match wins):
//   1. user inactive                                  -> DENY
//   2. permission key unknown                         -> DENY
//   3. target resource missing/deleted                -> DENY
//   4. workspace owner (workspace-scoped resources)   -> ALLOW
//   5. explicit DENY workspace override               -> DENY
//   6. explicit DENY board override                   -> DENY
//   7. explicit DENY chat room override               -> DENY
//   8. explicit DENY board inline permissions_json    -> DENY
//   9. explicit ALLOW workspace override              -> ALLOW
//   10. explicit ALLOW board override                 -> ALLOW
//   11. explicit ALLOW chat room override             -> ALLOW
//   12. explicit ALLOW board inline permissions_json  -> ALLOW
//   13. board role default                            -> ALLOW / DENY per matrix
//   14. chat room role default                        -> ALLOW / DENY per matrix
//   15. workspace role default (respecting access_scope) -> ALLOW / DENY per matrix
//   16. ownership (*_own permissions, resourceOwnerId == user_id) -> ALLOW
//   17. fallback deny.

import type { D1Database } from '@cloudflare/workers-types';
import {
  getBoardRoleDefaults,
  getChatRoomRoleDefaults,
  getWorkspaceRoleDefaults,
  isPermissionKeyExpanded,
  type PermissionKeyExpanded,
} from '@new-trello/shared';

import type {
  LoadedPermissionContext,
  PermissionContext,
  PermissionDecision,
  PermissionReason,
  PermissionSource,
  PermissionSubject,
} from './permission-types.js';
import { loadBoardContext } from '../context/board-context.js';
import { loadCardContext } from '../context/card-context.js';
import { loadChatRoomContext } from '../context/chat-room-context.js';
import { loadListContext } from '../context/list-context.js';
import { loadWorkspaceContext } from '../context/workspace-context.js';

// ---------------------------------------------------------------------------
// Scope classification (pure)
// ---------------------------------------------------------------------------

export type PermissionScope =
  | 'workspace'
  | 'board'
  | 'list'
  | 'card'
  | 'comment'
  | 'attachment'
  | 'chat'
  | 'media'
  | 'system';

export function resolvePermissionScope(permission: PermissionKeyExpanded): PermissionScope {
  if (permission.startsWith('workspace.')) return 'workspace';
  if (permission.startsWith('board.')) return 'board';
  if (permission.startsWith('list.')) return 'list';
  if (permission.startsWith('card.')) return 'card';
  if (permission.startsWith('comment.')) return 'comment';
  if (permission.startsWith('attachment.')) return 'attachment';
  if (permission.startsWith('chat.')) return 'chat';
  if (permission.startsWith('media.')) return 'media';
  if (permission.startsWith('telegram.target.')) return 'media';
  if (permission.startsWith('label.route.')) return 'media';
  return 'system';
}

export const isWorkspacePermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'workspace';
export const isBoardPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'board';
export const isListPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'list';
export const isCardPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'card';
export const isChatPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'chat';
export const isMediaPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'media';
export const isSystemPermission = (p: PermissionKeyExpanded) => resolvePermissionScope(p) === 'system';

function findOverrideEffect(
  overrides: { permission_key: string; effect: 'allow' | 'deny' }[] | undefined,
  permission: PermissionKeyExpanded,
): 'allow' | 'deny' | null {
  if (!overrides) return null;
  for (const o of overrides) {
    if (o.permission_key === permission) return o.effect;
  }
  return null;
}

/**
 * Maps a workspace role to the "virtual board role" used when evaluating
 * board-scoped permissions against full_workspace members who don't have an
 * explicit board_members row.
 */
function virtualBoardRoleFromWorkspaceRole(
  role: import('@new-trello/shared').WorkspaceRole,
): import('@new-trello/shared').BoardRole {
  switch (role) {
    case 'owner':
    case 'admin':
      return 'board_admin';
    case 'manager':
      return 'manager';
    case 'member':
      return 'editor';
    case 'viewer':
      return 'viewer';
    case 'limited_guest':
      // limited_guest never evaluates through the workspace path; this is a
      // defensive fallback that effectively denies everything.
      return 'viewer';
  }
}

function deny(
  permission: PermissionKeyExpanded,
  reason: PermissionReason,
  source: PermissionSource,
  subject: PermissionSubject,
  context: PermissionContext,
  debug?: Record<string, unknown>,
): PermissionDecision {
  return {
    allowed: false,
    permission,
    reason,
    source,
    user_id: subject.user_id,
    workspace_id: context.workspace_id ?? null,
    board_id: context.board_id ?? null,
    chat_room_id: context.chat_room_id ?? null,
    ...(debug ? { debug } : {}),
  };
}

function allow(
  permission: PermissionKeyExpanded,
  reason: PermissionReason,
  source: PermissionSource,
  subject: PermissionSubject,
  context: PermissionContext,
  debug?: Record<string, unknown>,
): PermissionDecision {
  return {
    allowed: true,
    permission,
    reason,
    source,
    user_id: subject.user_id,
    workspace_id: context.workspace_id ?? null,
    board_id: context.board_id ?? null,
    chat_room_id: context.chat_room_id ?? null,
    ...(debug ? { debug } : {}),
  };
}

// ---------------------------------------------------------------------------
// Pure resolver — takes a pre-loaded context
// ---------------------------------------------------------------------------

export function resolvePermission(params: {
  subject: PermissionSubject;
  permission: PermissionKeyExpanded;
  context: PermissionContext;
  loaded: LoadedPermissionContext;
}): PermissionDecision {
  const { subject, permission, context, loaded } = params;

  // (1) User must be active.
  if (subject.status !== 'active') {
    return deny(permission, 'DENIED_USER_INACTIVE', 'user_inactive', subject, context);
  }

  // (2) Permission key must be recognised.
  if (!isPermissionKeyExpanded(permission)) {
    return deny(permission, 'DENIED_UNKNOWN_PERMISSION', 'unknown_permission', subject, context);
  }

  const scope = resolvePermissionScope(permission);

  // (3) Target accessibility gate.
  if (scope === 'workspace' && (!loaded.workspace || loaded.workspace.deleted_at !== null)) {
    return deny(permission, 'DENIED_TARGET_INACCESSIBLE', 'target_inaccessible', subject, context);
  }
  if (
    (scope === 'board' || scope === 'list' || scope === 'card' ||
      scope === 'comment' || scope === 'attachment' || scope === 'media') &&
    (!loaded.board || loaded.board.deleted_at !== null)
  ) {
    return deny(permission, 'DENIED_TARGET_INACCESSIBLE', 'target_inaccessible', subject, context);
  }
  if (scope === 'chat' && (!loaded.chatRoom || loaded.chatRoom.deleted_at !== null)) {
    return deny(permission, 'DENIED_TARGET_INACCESSIBLE', 'target_inaccessible', subject, context);
  }

  // (4) Workspace owner shortcut — only for resources inside their workspace.
  const isWorkspaceOwnerForThis =
    loaded.workspaceMember?.role === 'owner' && loaded.workspaceMember.status === 'active';

  if (isWorkspaceOwnerForThis && scope !== 'system') {
    // Even the owner can be denied by explicit deny overrides; continue so we
    // can honour the "explicit deny wins" principle below. If no deny ever
    // fires, we fall through to an ALLOW.
  }

  // (5–8) Explicit deny sweeps.
  if (findOverrideEffect(loaded.workspaceOverrides, permission) === 'deny') {
    return deny(permission, 'EXPLICIT_DENY_WORKSPACE_OVERRIDE', 'workspace_permission_overrides', subject, context);
  }
  if (findOverrideEffect(loaded.boardOverrides, permission) === 'deny') {
    return deny(permission, 'EXPLICIT_DENY_BOARD_OVERRIDE', 'board_permission_overrides', subject, context);
  }
  if (findOverrideEffect(loaded.chatRoomOverrides, permission) === 'deny') {
    return deny(permission, 'EXPLICIT_DENY_CHAT_OVERRIDE', 'chat_room_permission_overrides', subject, context);
  }
  if (loaded.boardInlinePermissions?.[permission] === 'deny') {
    return deny(permission, 'EXPLICIT_DENY_INLINE', 'board_members.permissions_json', subject, context);
  }

  // If workspace owner and no deny fired, allow now (for workspace/board/list/card/comment/attachment/chat/media).
  if (isWorkspaceOwnerForThis && scope !== 'system') {
    return allow(permission, 'WORKSPACE_OWNER', 'workspace_owner', subject, context);
  }

  // (9–12) Explicit allow sweeps.
  if (findOverrideEffect(loaded.workspaceOverrides, permission) === 'allow') {
    return allow(permission, 'EXPLICIT_ALLOW_WORKSPACE_OVERRIDE', 'workspace_permission_overrides', subject, context);
  }
  if (findOverrideEffect(loaded.boardOverrides, permission) === 'allow') {
    return allow(permission, 'EXPLICIT_ALLOW_BOARD_OVERRIDE', 'board_permission_overrides', subject, context);
  }
  if (findOverrideEffect(loaded.chatRoomOverrides, permission) === 'allow') {
    return allow(permission, 'EXPLICIT_ALLOW_CHAT_OVERRIDE', 'chat_room_permission_overrides', subject, context);
  }
  if (loaded.boardInlinePermissions?.[permission] === 'allow') {
    return allow(permission, 'EXPLICIT_ALLOW_INLINE', 'board_members.permissions_json', subject, context);
  }

  // (13) Chat room role defaults (only for chat scope).
  if (scope === 'chat') {
    if (loaded.chatRoomMember?.status === 'active') {
      const allowedByChat = getChatRoomRoleDefaults(loaded.chatRoomMember.role)[permission];
      if (allowedByChat === true) {
        return allow(permission, 'ALLOWED_BY_CHAT_ROLE', 'chat_room_role_default', subject, context);
      }
      if (allowedByChat === false) {
        return deny(permission, 'DENIED_BY_CHAT_ROLE', 'chat_room_role_default', subject, context);
      }
    }
    // No chat membership -> no access.
    return deny(permission, 'DENIED_NO_MEMBERSHIP', 'no_membership', subject, context);
  }

  // (14) Board role defaults (board/list/card/comment/attachment/media scopes).
  if (scope === 'board' || scope === 'list' || scope === 'card' ||
      scope === 'comment' || scope === 'attachment' || scope === 'media') {
    if (loaded.boardMember?.status === 'active') {
      const allowedByBoard = getBoardRoleDefaults(loaded.boardMember.role)[permission];
      if (allowedByBoard === true) {
        return allow(permission, 'ALLOWED_BY_BOARD_ROLE', 'board_role_default', subject, context);
      }
      if (allowedByBoard === false) {
        // Fall through to ownership/workspace if applicable.
      }
    }

    if (loaded.workspaceMember?.status === 'active') {
      // assigned_boards_only users without a board_members row get nothing.
      if (loaded.workspaceMember.access_scope === 'assigned_boards_only' && !loaded.boardMember) {
        return deny(permission, 'DENIED_ASSIGNED_BOARDS_ONLY', 'access_scope_restricted', subject, context);
      }
      if (loaded.workspaceMember.access_scope === 'full_workspace') {
        // full_workspace members inherit a virtual board role unless they have
        // a specific board_members row (handled above).
        if (!loaded.boardMember) {
          const virtualRole = virtualBoardRoleFromWorkspaceRole(loaded.workspaceMember.role);
          const allowedByVirtual = getBoardRoleDefaults(virtualRole)[permission];
          if (allowedByVirtual === true) {
            return allow(permission, 'ALLOWED_BY_BOARD_ROLE', 'board_role_default', subject, context);
          }
        }
      }
    } else {
      return deny(permission, 'DENIED_NO_MEMBERSHIP', 'no_membership', subject, context);
    }

    // Ownership fallback for *_own style permissions.
    if (
      (permission === 'comment.update_own' || permission === 'comment.delete_own' ||
        permission === 'attachment.delete_own') &&
      loaded.resourceOwnerId &&
      loaded.resourceOwnerId === subject.user_id
    ) {
      return allow(permission, 'ALLOWED_BY_OWNERSHIP', 'ownership', subject, context);
    }

    return deny(permission, 'DENIED_BY_BOARD_ROLE', 'board_role_default', subject, context);
  }

  // (15) Workspace role defaults.
  if (scope === 'workspace') {
    if (!loaded.workspaceMember || loaded.workspaceMember.status !== 'active') {
      return deny(permission, 'DENIED_NO_MEMBERSHIP', 'no_membership', subject, context);
    }
    const allowedByWs = getWorkspaceRoleDefaults(loaded.workspaceMember.role)[permission];
    if (allowedByWs === true) {
      return allow(permission, 'ALLOWED_BY_WORKSPACE_ROLE', 'workspace_role_default', subject, context);
    }
    return deny(permission, 'DENIED_BY_WORKSPACE_ROLE', 'workspace_role_default', subject, context);
  }

  // (16) System scope: not grantable through membership yet; defer to Tahap
  // 15+ when platform_admin is wired. Tahap 6 denies by default.
  return deny(permission, 'DENIED_NO_EXPLICIT_ALLOW', 'fallback_deny', subject, context);
}

// ---------------------------------------------------------------------------
// Orchestrator — loads context, then resolves
// ---------------------------------------------------------------------------

async function loadContextForPermission(
  db: D1Database,
  userId: string,
  permission: PermissionKeyExpanded,
  context: PermissionContext,
): Promise<LoadedPermissionContext> {
  const scope = resolvePermissionScope(permission);

  // Pick the deepest loader that has a key to hang on to; each loader folds
  // in parent context (list -> board -> workspace).
  if (scope === 'chat' && context.chat_room_id) {
    return loadChatRoomContext(db, userId, context.chat_room_id);
  }
  if (context.card_id) {
    return loadCardContext(db, userId, context.card_id);
  }
  if (context.list_id) {
    return loadListContext(db, userId, context.list_id);
  }
  if (context.board_id) {
    return loadBoardContext(db, userId, context.board_id);
  }
  if (context.workspace_id) {
    return loadWorkspaceContext(db, userId, context.workspace_id);
  }
  return {};
}

export interface HasPermissionParams {
  db: D1Database;
  subject: PermissionSubject;
  permission: PermissionKeyExpanded;
  context: PermissionContext;
}

export async function hasPermission(
  params: HasPermissionParams,
): Promise<PermissionDecision> {
  const { db, subject, permission, context } = params;
  if (!isPermissionKeyExpanded(permission)) {
    return {
      allowed: false,
      permission,
      reason: 'DENIED_UNKNOWN_PERMISSION',
      source: 'unknown_permission',
      user_id: subject.user_id,
    };
  }
  const loaded = await loadContextForPermission(db, subject.user_id, permission, context);
  return resolvePermission({ subject, permission, context, loaded });
}

export function parseInlinePermissionsJson(json: string | null | undefined):
  | import('./permission-types.js').InlinePermissions
  | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const clean: Record<string, 'allow' | 'deny'> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'allow' || v === 'deny') clean[k] = v;
    }
    return clean;
  } catch {
    return null;
  }
}
