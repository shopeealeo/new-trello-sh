// apps/web/src/lib/api/command-api.ts

import { apiGet } from './client.js';

export type CommandResultType =
  | 'workspace'
  | 'board'
  | 'list'
  | 'card'
  | 'member'
  | 'action';

export interface CommandResultItem {
  id: string;
  type: CommandResultType;
  title: string;
  subtitle: string | null;
  icon: string;
  deep_link_uri: string | null;
  metadata: Record<string, unknown>;
}

export interface CommandResultGroup {
  type: CommandResultType;
  label: string;
  items: CommandResultItem[];
}

export interface CommandSearchResponse {
  groups: CommandResultGroup[];
}

export function searchCommandCenter(
  query: string,
  context: { workspaceId?: string | null; boardId?: string | null; limit?: number } = {},
): Promise<CommandSearchResponse> {
  const q: Record<string, string> = { q: query };
  if (context.workspaceId) q.workspace_id = context.workspaceId;
  if (context.boardId) q.board_id = context.boardId;
  if (context.limit) q.limit = String(context.limit);
  return apiGet<CommandSearchResponse>('/command-center/search', { query: q });
}
