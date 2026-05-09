// apps/worker/src/permissions/__tests__/permission-service.test.ts
//
// Pure unit tests for resolvePermission(). We build a PermissionSubject and
// LoadedPermissionContext by hand so no D1 is needed.

import { describe, expect, it } from 'vitest';
import { resolvePermission, resolvePermissionScope } from '../permission-service.js';
import type {
  LoadedBoard,
  LoadedBoardMember,
  LoadedChatRoom,
  LoadedChatRoomMember,
  LoadedPermissionContext,
  LoadedWorkspace,
  LoadedWorkspaceMember,
  PermissionSubject,
} from '../permission-types.js';

const USER_ID = 'user-1';
const OTHER_USER_ID = 'user-2';

function subject(overrides: Partial<PermissionSubject> = {}): PermissionSubject {
  return {
    user_id: USER_ID,
    email: 'user@example.com',
    status: 'active',
    ...overrides,
  };
}

function workspace(role: LoadedWorkspaceMember['role'],
                   access: LoadedWorkspaceMember['access_scope'] = 'full_workspace'): {
  workspace: LoadedWorkspace;
  workspaceMember: LoadedWorkspaceMember;
} {
  return {
    workspace: {
      id: 'ws-1', name: 'WS', slug: 'ws',
      deleted_at: null, archived_at: null, created_by: 'founder',
    },
    workspaceMember: {
      id: 'wm-1', workspace_id: 'ws-1', user_id: USER_ID,
      role, access_scope: access, status: 'active',
    },
  };
}

function board(
  visibility: LoadedBoard['visibility'] = 'workspace',
  extra: Partial<LoadedBoardMember> | null = null,
): { board: LoadedBoard; boardMember: LoadedBoardMember | null } {
  return {
    board: {
      id: 'b-1', workspace_id: 'ws-1', name: 'B', slug: 'b',
      visibility, deleted_at: null, archived_at: null, created_by: 'founder',
    },
    boardMember: extra
      ? {
          id: 'bm-1', board_id: 'b-1', user_id: USER_ID,
          role: 'editor', permissions_json: null, status: 'active',
          ...extra,
        }
      : null,
  };
}

function chatRoom(role: LoadedChatRoomMember['role'] | null): {
  chatRoom: LoadedChatRoom;
  chatRoomMember: LoadedChatRoomMember | null;
} {
  return {
    chatRoom: {
      id: 'cr-1', workspace_id: 'ws-1', board_id: null, name: 'Room',
      visibility: 'workspace_members', deleted_at: null, archived_at: null,
      created_by: 'founder',
    },
    chatRoomMember: role
      ? { id: 'crm-1', room_id: 'cr-1', user_id: USER_ID, role, status: 'active' }
      : null,
  };
}

describe('scope classification', () => {
  it('classifies keys by prefix', () => {
    expect(resolvePermissionScope('workspace.view')).toBe('workspace');
    expect(resolvePermissionScope('board.view')).toBe('board');
    expect(resolvePermissionScope('list.create')).toBe('list');
    expect(resolvePermissionScope('card.move')).toBe('card');
    expect(resolvePermissionScope('comment.create')).toBe('comment');
    expect(resolvePermissionScope('attachment.upload')).toBe('attachment');
    expect(resolvePermissionScope('chat.room.view')).toBe('chat');
    expect(resolvePermissionScope('media.capture.create')).toBe('media');
    expect(resolvePermissionScope('telegram.target.create')).toBe('media');
    expect(resolvePermissionScope('label.route.create')).toBe('media');
    expect(resolvePermissionScope('audit_log.view')).toBe('system');
  });
});

describe('workspace owner shortcut', () => {
  it('owner allowed workspace.delete in own workspace', () => {
    const decision = resolvePermission({
      subject: subject(),
      permission: 'workspace.delete',
      context: { workspace_id: 'ws-1' },
      loaded: workspace('owner'),
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('WORKSPACE_OWNER');
  });

  it('master_account who is NOT in workspace_members cannot view another workspace', () => {
    const decision = resolvePermission({
      subject: subject({ is_master_account: true }),
      permission: 'workspace.view',
      context: { workspace_id: 'ws-1' },
      loaded: {
        workspace: {
          id: 'ws-1', name: 'Other', slug: 'other', deleted_at: null,
          archived_at: null, created_by: 'someone-else',
        },
      },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_NO_MEMBERSHIP');
  });
});

describe('admin, manager, viewer defaults', () => {
  it('admin allowed workspace.invite_member', () => {
    const decision = resolvePermission({
      subject: subject(),
      permission: 'workspace.invite_member',
      context: { workspace_id: 'ws-1' },
      loaded: workspace('admin'),
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('ALLOWED_BY_WORKSPACE_ROLE');
  });

  it('manager default denied workspace.create_board', () => {
    const decision = resolvePermission({
      subject: subject(),
      permission: 'workspace.create_board',
      context: { workspace_id: 'ws-1' },
      loaded: workspace('manager'),
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_BY_WORKSPACE_ROLE');
  });

  it('manager can create_board when workspace override grants allow', () => {
    const ctx = workspace('manager');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'workspace.create_board',
      context: { workspace_id: 'ws-1' },
      loaded: {
        ...ctx,
        workspaceOverrides: [
          { permission_key: 'workspace.create_board', effect: 'allow' },
        ],
      },
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('EXPLICIT_ALLOW_WORKSPACE_OVERRIDE');
  });

  it('viewer denied card.create', () => {
    const ws = workspace('viewer');
    const bd = board('workspace');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'card.create',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(false);
  });

  it('limited_guest denied workspace.view_all_boards', () => {
    const ws = workspace('limited_guest', 'assigned_boards_only');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'workspace.view_all_boards',
      context: { workspace_id: 'ws-1' },
      loaded: ws,
    });
    expect(decision.allowed).toBe(false);
  });
});

describe('board membership and access_scope', () => {
  it('assigned_boards_only without board_members is denied', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', null);
    const decision = resolvePermission({
      subject: subject(),
      permission: 'board.view',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_ASSIGNED_BOARDS_ONLY');
  });

  it('assigned_boards_only with board_members allowed for their role', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'editor' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'card.create',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('ALLOWED_BY_BOARD_ROLE');
  });

  it('board_admin allowed board.invite_member', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'board_admin' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'board.invite_member',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(true);
  });

  it('editor allowed card.update but denied board.invite_member', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'editor' });
    const update = resolvePermission({
      subject: subject(),
      permission: 'card.update',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    const invite = resolvePermission({
      subject: subject(),
      permission: 'board.invite_member',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(update.allowed).toBe(true);
    expect(invite.allowed).toBe(false);
  });

  it('commenter allowed comment.create but denied card.move', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'commenter' });
    const comment = resolvePermission({
      subject: subject(),
      permission: 'comment.create',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    const move = resolvePermission({
      subject: subject(),
      permission: 'card.move',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(comment.allowed).toBe(true);
    expect(move.allowed).toBe(false);
  });
});

describe('external_client overrides', () => {
  it('external_client denied comment.create by default', () => {
    const ws = workspace('limited_guest', 'assigned_boards_only');
    const bd = board('workspace', { role: 'external_client' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'comment.create',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(false);
  });

  it('external_client allowed comment.create when board override allows', () => {
    const ws = workspace('limited_guest', 'assigned_boards_only');
    const bd = board('workspace', { role: 'external_client' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'comment.create',
      context: { board_id: 'b-1' },
      loaded: {
        ...ws,
        ...bd,
        boardOverrides: [{ permission_key: 'comment.create', effect: 'allow' }],
      },
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('EXPLICIT_ALLOW_BOARD_OVERRIDE');
  });
});

describe('explicit deny beats allow', () => {
  it('board_permission_overrides deny wins over board role allow', () => {
    const ws = workspace('admin');
    const bd = board('workspace');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'card.delete',
      context: { board_id: 'b-1' },
      loaded: {
        ...ws,
        ...bd,
        boardOverrides: [{ permission_key: 'card.delete', effect: 'deny' }],
      },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('EXPLICIT_DENY_BOARD_OVERRIDE');
  });

  it('board_members.permissions_json deny beats board role allow', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', {
      role: 'editor',
      permissions_json: '{"card.update":"deny"}',
    });
    // Inline deny wins even though editor default allows card.update.
    const decision = resolvePermission({
      subject: subject(),
      permission: 'card.update',
      context: { board_id: 'b-1' },
      loaded: {
        ...ws,
        ...bd,
        boardInlinePermissions: { 'card.update': 'deny' },
      },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('EXPLICIT_DENY_INLINE');
  });

  it('inline allow opens up a denied default', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', {
      role: 'viewer',
      permissions_json: '{"card.create":"allow"}',
    });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'card.create',
      context: { board_id: 'b-1' },
      loaded: {
        ...ws,
        ...bd,
        boardInlinePermissions: { 'card.create': 'allow' },
      },
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('EXPLICIT_ALLOW_INLINE');
  });
});

describe('chat room', () => {
  it('chat viewer denied chat.room.send_message', () => {
    const ws = workspace('member');
    const cr = chatRoom('viewer');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'chat.room.send_message',
      context: { chat_room_id: 'cr-1' },
      loaded: { ...ws, ...cr },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_BY_CHAT_ROLE');
  });

  it('chat member allowed chat.room.send_message', () => {
    const ws = workspace('member');
    const cr = chatRoom('member');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'chat.room.send_message',
      context: { chat_room_id: 'cr-1' },
      loaded: { ...ws, ...cr },
    });
    expect(decision.allowed).toBe(true);
  });

  it('moderator allowed chat.room.delete_any_message', () => {
    const ws = workspace('member');
    const cr = chatRoom('moderator');
    const decision = resolvePermission({
      subject: subject(),
      permission: 'chat.room.delete_any_message',
      context: { chat_room_id: 'cr-1' },
      loaded: { ...ws, ...cr },
    });
    expect(decision.allowed).toBe(true);
  });

  it('chat without membership denied', () => {
    const ws = workspace('member');
    const cr = chatRoom(null);
    const decision = resolvePermission({
      subject: subject(),
      permission: 'chat.room.view',
      context: { chat_room_id: 'cr-1' },
      loaded: { ...ws, ...cr },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_NO_MEMBERSHIP');
  });
});

describe('media scope', () => {
  it('media.capture.finalize denied without board access', () => {
    const decision = resolvePermission({
      subject: subject(),
      permission: 'media.capture.finalize',
      context: { board_id: 'b-1' },
      loaded: {}, // no board loaded -> target inaccessible
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_TARGET_INACCESSIBLE');
  });

  it('media.capture.finalize allowed for board editor', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'editor' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'media.capture.finalize',
      context: { board_id: 'b-1' },
      loaded: { ...ws, ...bd },
    });
    expect(decision.allowed).toBe(true);
  });
});

describe('ownership-based permissions', () => {
  it('comment.delete_own allowed when resourceOwnerId matches subject', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'viewer' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'comment.delete_own',
      context: { comment_id: 'c-1' },
      loaded: { ...ws, ...bd, resourceOwnerId: USER_ID },
    });
    expect(decision.allowed).toBe(true);
  });

  it('comment.delete_own denied when owned by someone else', () => {
    const ws = workspace('member', 'assigned_boards_only');
    const bd = board('workspace', { role: 'viewer' });
    const decision = resolvePermission({
      subject: subject(),
      permission: 'comment.delete_own',
      context: { comment_id: 'c-1' },
      loaded: { ...ws, ...bd, resourceOwnerId: OTHER_USER_ID },
    });
    expect(decision.allowed).toBe(false);
  });
});

describe('inactive subject', () => {
  it('denied when user status is not active', () => {
    const decision = resolvePermission({
      subject: subject({ status: 'suspended' }),
      permission: 'workspace.view',
      context: { workspace_id: 'ws-1' },
      loaded: workspace('admin'),
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_USER_INACTIVE');
  });
});

describe('unknown permission', () => {
  it('returns DENIED_UNKNOWN_PERMISSION for garbage keys', () => {
    const decision = resolvePermission({
      subject: subject(),
      // cast bypasses compile-time check to simulate a malformed caller.
      permission: 'foo.bar' as unknown as 'workspace.view',
      context: { workspace_id: 'ws-1' },
      loaded: workspace('admin'),
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('DENIED_UNKNOWN_PERMISSION');
  });
});
