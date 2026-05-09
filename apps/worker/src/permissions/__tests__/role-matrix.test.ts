// apps/worker/src/permissions/__tests__/role-matrix.test.ts
//
// Pure checks on the static role matrices exported from @new-trello/shared.

import { describe, expect, it } from 'vitest';
import {
  BOARD_ROLE_MATRIX,
  CHAT_ROOM_ROLE_MATRIX,
  WORKSPACE_ROLE_MATRIX,
  getBoardRoleDefaults,
  getChatRoomRoleDefaults,
  getWorkspaceRoleDefaults,
} from '@new-trello/shared';

describe('role matrix: workspace', () => {
  it('owner has workspace.delete', () => {
    expect(WORKSPACE_ROLE_MATRIX.owner['workspace.delete']).toBe(true);
  });

  it('admin cannot delete workspace', () => {
    expect(WORKSPACE_ROLE_MATRIX.admin['workspace.delete']).toBe(false);
  });

  it('manager denied workspace.create_board by default', () => {
    expect(WORKSPACE_ROLE_MATRIX.manager['workspace.create_board']).toBe(false);
  });

  it('viewer can only view', () => {
    expect(WORKSPACE_ROLE_MATRIX.viewer['workspace.view']).toBe(true);
    expect(WORKSPACE_ROLE_MATRIX.viewer['workspace.update']).toBe(false);
    expect(WORKSPACE_ROLE_MATRIX.viewer['workspace.invite_member']).toBe(false);
  });

  it('limited_guest cannot view_all_boards or create_board', () => {
    expect(WORKSPACE_ROLE_MATRIX.limited_guest['workspace.view_all_boards']).toBe(false);
    expect(WORKSPACE_ROLE_MATRIX.limited_guest['workspace.create_board']).toBe(false);
  });

  it('helper returns the same map', () => {
    expect(getWorkspaceRoleDefaults('admin')).toBe(WORKSPACE_ROLE_MATRIX.admin);
  });
});

describe('role matrix: board', () => {
  it('board_admin can invite member', () => {
    expect(BOARD_ROLE_MATRIX.board_admin['board.invite_member']).toBe(true);
  });

  it('editor can update card but cannot invite', () => {
    expect(BOARD_ROLE_MATRIX.editor['card.update']).toBe(true);
    // editor has no board.invite_member key at all -> treat as deny.
    expect(BOARD_ROLE_MATRIX.editor['board.invite_member']).toBeUndefined();
  });

  it('commenter can comment but cannot move card', () => {
    expect(BOARD_ROLE_MATRIX.commenter['comment.create']).toBe(true);
    expect(BOARD_ROLE_MATRIX.commenter['card.move']).toBeUndefined();
  });

  it('external_client default denied comment.create', () => {
    expect(BOARD_ROLE_MATRIX.external_client['comment.create']).toBeUndefined();
    expect(BOARD_ROLE_MATRIX.external_client['card.view']).toBe(true);
  });

  it('viewer is read-only', () => {
    expect(BOARD_ROLE_MATRIX.viewer['board.view']).toBe(true);
    expect(BOARD_ROLE_MATRIX.viewer['card.create']).toBeUndefined();
  });

  it('helper returns the map', () => {
    expect(getBoardRoleDefaults('editor')).toBe(BOARD_ROLE_MATRIX.editor);
  });
});

describe('role matrix: chat room', () => {
  it('room_owner has every chat permission', () => {
    const keys = [
      'chat.room.view',
      'chat.room.send_message',
      'chat.room.reply',
      'chat.room.delete_own_message',
      'chat.room.delete_any_message',
      'chat.room.manage_members',
      'chat.room.manage_settings',
      'chat.room.view_history',
      'chat.room.attach_file',
    ];
    for (const k of keys) {
      expect(CHAT_ROOM_ROLE_MATRIX.room_owner[k]).toBe(true);
    }
  });

  it('viewer cannot send_message', () => {
    expect(CHAT_ROOM_ROLE_MATRIX.viewer['chat.room.send_message']).toBe(false);
    expect(CHAT_ROOM_ROLE_MATRIX.viewer['chat.room.view']).toBe(true);
  });

  it('member can send_message', () => {
    expect(CHAT_ROOM_ROLE_MATRIX.member['chat.room.send_message']).toBe(true);
  });

  it('moderator can delete_any_message', () => {
    expect(CHAT_ROOM_ROLE_MATRIX.moderator['chat.room.delete_any_message']).toBe(true);
  });

  it('helper returns the map', () => {
    expect(getChatRoomRoleDefaults('member')).toBe(CHAT_ROOM_ROLE_MATRIX.member);
  });
});
