// apps/web/src/lib/api/board-api.ts

import { apiGet } from './client.js';

export interface BoardSummary {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: 'workspace' | 'private' | 'assigned_only';
  status: 'active' | 'archived' | 'deleted';
  position: string;
  server_revision: number;
  created_at: number;
  created_by: string;
  archived_at: number | null;
  member_count?: number;
  list_count?: number;
  card_count?: number;
  board_role?:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest'
    | null;
}

export function listBoardsForWorkspace(
  workspaceId: string,
  options?: { includeArchived?: boolean },
): Promise<{ boards: BoardSummary[] }> {
  const q: Record<string, string> = {};
  if (options?.includeArchived) q.include_archived = 'true';
  return apiGet<{ boards: BoardSummary[] }>(
    `/workspaces/${workspaceId}/boards`,
    { query: Object.keys(q).length > 0 ? q : undefined },
  );
}

export function getBoard(
  boardId: string,
): Promise<{ board: BoardSummary }> {
  return apiGet<{ board: BoardSummary }>(`/boards/${boardId}`);
}
