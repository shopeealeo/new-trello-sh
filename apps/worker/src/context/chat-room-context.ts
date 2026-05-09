// apps/worker/src/context/chat-room-context.ts

import type { D1Database } from '@cloudflare/workers-types';
import { all, one } from '../db/d1.js';
import type {
  LoadedChatRoom,
  LoadedChatRoomMember,
  LoadedPermissionContext,
  LoadedPermissionOverride,
} from '../permissions/permission-types.js';
import { loadWorkspaceContext } from './workspace-context.js';
import { loadBoardContext } from './board-context.js';

export async function loadChatRoomContext(
  db: D1Database,
  userId: string,
  chatRoomId: string,
): Promise<LoadedPermissionContext> {
  const chatRoom = await one<LoadedChatRoom>(
    db
      .prepare(
        `SELECT id, workspace_id, board_id, name, visibility,
                deleted_at, archived_at, created_by
           FROM chat_rooms WHERE id = ?`,
      )
      .bind(chatRoomId),
  );
  if (!chatRoom) return { chatRoom: null };

  const baseContext = chatRoom.board_id
    ? await loadBoardContext(db, userId, chatRoom.board_id)
    : await loadWorkspaceContext(db, userId, chatRoom.workspace_id);

  const chatRoomMember = await one<LoadedChatRoomMember>(
    db
      .prepare(
        `SELECT id, room_id, user_id, role, status
           FROM chat_room_members
          WHERE room_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(chatRoomId, userId),
  );

  const chatRoomOverrides = await all<LoadedPermissionOverride>(
    db
      .prepare(
        `SELECT permission_key, effect
           FROM chat_room_permission_overrides
          WHERE room_id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .bind(chatRoomId, userId),
  );

  return {
    ...baseContext,
    chatRoom,
    chatRoomMember,
    chatRoomOverrides,
  };
}
