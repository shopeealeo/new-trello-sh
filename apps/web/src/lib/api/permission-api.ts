// apps/web/src/lib/api/permission-api.ts

import { apiGet } from './client.js';

export interface EffectivePermissionsResponse {
  permissions: Record<string, boolean>;
  is_master_account: boolean;
  user_id: string;
  context: {
    workspace_id: string | null;
    board_id: string | null;
    card_id: string | null;
    chat_room_id: string | null;
  };
}

export function getEffectivePermissions(query: {
  workspaceId?: string;
  boardId?: string;
  cardId?: string;
  chatRoomId?: string;
}): Promise<EffectivePermissionsResponse> {
  const q: Record<string, string> = {};
  if (query.workspaceId) q.workspace_id = query.workspaceId;
  if (query.boardId) q.board_id = query.boardId;
  if (query.cardId) q.card_id = query.cardId;
  if (query.chatRoomId) q.chat_room_id = query.chatRoomId;
  return apiGet<EffectivePermissionsResponse>('/permissions/effective', {
    query: Object.keys(q).length > 0 ? q : undefined,
  });
}
