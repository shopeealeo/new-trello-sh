// apps/web/src/lib/api/activity-api.ts

import { apiGet } from './client.js';

export type ActivityCategory =
  | 'comments'
  | 'deletions'
  | 'edits'
  | 'structure_changes'
  | 'movement'
  | 'attachments'
  | 'permissions'
  | 'invitations'
  | 'backups'
  | 'purges'
  | 'system'
  | 'security';

export type ActivityVisibilityScope =
  | 'internal'
  | 'workspace_members'
  | 'board_members'
  | 'external_visible'
  | 'system_only';

export interface ActivityLogItem {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action_type: string;
  category: ActivityCategory;
  summary: string | null;
  actor: {
    id: string | null;
    display_name: string | null;
    photo_url: string | null;
  };
  before_json: string | null;
  after_json: string | null;
  metadata_json: string | null;
  visibility_scope: ActivityVisibilityScope;
  deep_link_uri: string | null;
  created_at: number;
}

export interface ActivityQueryResponse {
  items: ActivityLogItem[];
  next_cursor: string | null;
}

export interface ActivityFilters {
  category?: ActivityCategory | null;
  entity_type?: string | null;
  entity_id?: string | null;
  actor_id?: string | null;
  q?: string | null;
  from?: number | null;
  to?: number | null;
  limit?: number;
  cursor?: string | null;
}

function filtersToQuery(filters?: ActivityFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (!filters) return query;
  const entries: Array<[keyof ActivityFilters, unknown]> = [
    ['category', filters.category ?? null],
    ['entity_type', filters.entity_type ?? null],
    ['entity_id', filters.entity_id ?? null],
    ['actor_id', filters.actor_id ?? null],
    ['q', filters.q ?? null],
    ['from', filters.from ?? null],
    ['to', filters.to ?? null],
    ['limit', filters.limit ?? null],
    ['cursor', filters.cursor ?? null],
  ];
  for (const [key, value] of entries) {
    if (value !== null && value !== undefined && String(value).length > 0) {
      query[key as string] = String(value);
    }
  }
  return query;
}

export function getWorkspaceActivity(
  workspaceId: string,
  filters?: ActivityFilters,
): Promise<ActivityQueryResponse> {
  return apiGet<ActivityQueryResponse>(
    `/workspaces/${workspaceId}/activity`,
    { query: filtersToQuery(filters) },
  );
}

export function getBoardActivity(
  boardId: string,
  filters?: ActivityFilters,
): Promise<ActivityQueryResponse> {
  return apiGet<ActivityQueryResponse>(
    `/boards/${boardId}/activity`,
    { query: filtersToQuery(filters) },
  );
}

export function getCardActivity(
  cardId: string,
  filters?: ActivityFilters,
): Promise<ActivityQueryResponse> {
  return apiGet<ActivityQueryResponse>(
    `/cards/${cardId}/activity`,
    { query: filtersToQuery(filters) },
  );
}
