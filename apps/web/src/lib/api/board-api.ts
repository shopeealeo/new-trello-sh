// apps/web/src/lib/api/board-api.ts
//
// Frontend API untuk board + invitation + member + permission override (Tahap 8).

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client.js';

export type BoardRole =
  | 'board_admin'
  | 'manager'
  | 'editor'
  | 'commenter'
  | 'viewer'
  | 'external_client';

export type BoardVisibility = 'workspace' | 'private' | 'assigned_only';

// ---------------- Board CRUD -----------------------------------------------

export interface BoardSummary {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: BoardVisibility;
  position: string;
  board_role: BoardRole | null;
  member_status: 'active' | 'suspended' | 'removed' | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  list_count: number;
  card_count: number;
  member_count: number;
}

export interface BoardDetail extends BoardSummary {
  created_by: string;
  deleted_at: number | null;
  server_revision: number;
}

export function listBoards(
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

export interface CreateBoardInput {
  id: string;
  mutation_id: string;
  name: string;
  description: string | null;
  visibility: BoardVisibility;
  position: string | null;
}

export function createBoard(
  workspaceId: string,
  input: CreateBoardInput,
): Promise<{ board: BoardDetail }> {
  return apiPost<{ board: BoardDetail }>(
    `/workspaces/${workspaceId}/boards`,
    input,
  );
}

export function getBoard(
  boardId: string,
): Promise<{ board: BoardDetail }> {
  return apiGet<{ board: BoardDetail }>(`/boards/${boardId}`);
}

export interface UpdateBoardInput {
  mutation_id: string;
  expected_revision: number;
  name?: string;
  description?: string | null;
  visibility?: BoardVisibility;
}

export function updateBoard(
  boardId: string,
  input: UpdateBoardInput,
): Promise<{ board: BoardDetail }> {
  return apiPatch<{ board: BoardDetail }>(`/boards/${boardId}`, input);
}

export function archiveBoard(
  boardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ board: BoardDetail; message: string }> {
  return apiPost<{ board: BoardDetail; message: string }>(
    `/boards/${boardId}/archive`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function restoreBoard(
  boardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ board: BoardDetail; message: string }> {
  return apiPost<{ board: BoardDetail; message: string }>(
    `/boards/${boardId}/restore`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function deleteBoard(
  boardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ board: BoardDetail; message: string }> {
  return apiDelete<{ board: BoardDetail; message: string }>(
    `/boards/${boardId}`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

// ---------------- Board Invitations ----------------------------------------

export interface BoardInvitation {
  id: string;
  workspace_id: string;
  board_id: string;
  email: string;
  role: BoardRole;
  permissions_json: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invited_by: string | null;
  accepted_by: string | null;
  created_at: number;
  updated_at: number;
  expires_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
}

export function listBoardInvitations(
  boardId: string,
  filters?: {
    status?: 'pending' | 'accepted' | 'revoked' | 'expired';
    limit?: number;
  },
): Promise<{ invitations: BoardInvitation[] }> {
  const q: Record<string, string | number> = {};
  if (filters?.status) q.status = filters.status;
  if (filters?.limit) q.limit = filters.limit;
  return apiGet<{ invitations: BoardInvitation[] }>(
    `/boards/${boardId}/invitations`,
    { query: Object.keys(q).length > 0 ? q : undefined },
  );
}

export interface CreateBoardInvitationInput {
  id: string;
  mutation_id: string;
  email: string;
  role: BoardRole;
  permissions_json: Record<string, 'allow' | 'deny'> | null;
  expires_in_days?: number;
}

export function createBoardInvitation(
  boardId: string,
  input: CreateBoardInvitationInput,
): Promise<{ invitation: BoardInvitation; message: string }> {
  return apiPost<{ invitation: BoardInvitation; message: string }>(
    `/boards/${boardId}/invitations`,
    input,
  );
}

export function revokeBoardInvitation(
  boardId: string,
  invitationId: string,
  mutationId: string,
): Promise<{ invitation: BoardInvitation; message: string }> {
  return apiPost<{ invitation: BoardInvitation; message: string }>(
    `/boards/${boardId}/invitations/${invitationId}/revoke`,
    { mutation_id: mutationId },
  );
}

export function acceptBoardInvitation(
  invitationId: string,
  mutationId: string,
): Promise<{
  invitation: BoardInvitation;
  board_membership: { id: string; board_id: string; role: BoardRole };
  workspace_membership_created: boolean;
  workspace_id: string;
  message: string;
}> {
  return apiPost(`/invitations/board/${invitationId}/accept`, {
    mutation_id: mutationId,
  });
}

// ---------------- Board Members --------------------------------------------

export interface BoardMember {
  id: string;
  board_id: string;
  user_id: string;
  display_name: string | null;
  email: string;
  photo_url: string | null;
  role: BoardRole;
  permissions_json: string | null;
  status: 'active' | 'suspended' | 'removed';
  joined_at: number;
}

export function listBoardMembers(
  boardId: string,
): Promise<{ members: BoardMember[] }> {
  return apiGet<{ members: BoardMember[] }>(`/boards/${boardId}/members`);
}

export interface UpdateBoardMemberInput {
  mutation_id: string;
  role: BoardRole;
  permissions_json: Record<string, 'allow' | 'deny'> | null;
}

export function updateBoardMember(
  boardId: string,
  userId: string,
  input: UpdateBoardMemberInput,
): Promise<{ member: BoardMember }> {
  return apiPatch<{ member: BoardMember }>(
    `/boards/${boardId}/members/${userId}`,
    input,
  );
}

export function removeBoardMember(
  boardId: string,
  userId: string,
  mutationId: string,
): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(
    `/boards/${boardId}/members/${userId}`,
    { mutation_id: mutationId },
  );
}

// ---------------- Board Permission Overrides -------------------------------

export interface BoardPermissionOverride {
  id: string;
  board_id: string;
  user_id: string;
  permission_key: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  created_by: string | null;
  created_at: number;
  revoked_at: number | null;
  revoked_by: string | null;
}

export interface BoardUserPermissionsResponse {
  role: BoardRole | null;
  permissions_json: string | null;
  overrides: BoardPermissionOverride[];
}

export function getBoardUserPermissions(
  boardId: string,
  userId: string,
): Promise<BoardUserPermissionsResponse> {
  return apiGet<BoardUserPermissionsResponse>(
    `/boards/${boardId}/permissions/${userId}`,
  );
}

export interface SetBoardPermissionOverrideInput {
  mutation_id: string;
  effect: 'allow' | 'deny';
  reason?: string | null;
}

export function setBoardPermissionOverride(
  boardId: string,
  userId: string,
  permissionKey: string,
  input: SetBoardPermissionOverrideInput,
): Promise<{ override: BoardPermissionOverride }> {
  return apiPut<{ override: BoardPermissionOverride }>(
    `/boards/${boardId}/permissions/${userId}/${encodeURIComponent(permissionKey)}`,
    input,
  );
}

export function removeBoardPermissionOverride(
  boardId: string,
  userId: string,
  permissionKey: string,
  mutationId: string,
): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(
    `/boards/${boardId}/permissions/${userId}/${encodeURIComponent(permissionKey)}`,
    { mutation_id: mutationId },
  );
}
