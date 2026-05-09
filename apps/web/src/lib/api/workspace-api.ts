// apps/web/src/lib/api/workspace-api.ts

import { apiGet } from './client.js';

export interface WorkspaceDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: 'private' | 'invite_only' | 'public';
  status: 'active' | 'archived' | 'deleted';
  server_revision: number;
  created_at: number;
  created_by: string;
  member_count?: number;
  board_count?: number;
  role?:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest'
    | null;
  access_scope?: 'full_workspace' | 'assigned_boards_only' | null;
}

export interface ListWorkspacesResponse {
  workspaces: WorkspaceDetail[];
  can_create_workspace: boolean;
}

export function listWorkspaces(options?: {
  includeArchived?: boolean;
}): Promise<ListWorkspacesResponse> {
  const q: Record<string, string> = {};
  if (options?.includeArchived) q.include_archived = 'true';
  return apiGet<ListWorkspacesResponse>('/workspaces', {
    query: Object.keys(q).length > 0 ? q : undefined,
  });
}

export function getWorkspace(
  workspaceId: string,
): Promise<{ workspace: WorkspaceDetail }> {
  return apiGet<{ workspace: WorkspaceDetail }>(`/workspaces/${workspaceId}`);
}
