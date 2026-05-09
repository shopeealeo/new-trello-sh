// apps/web/src/lib/api/workspace-api.ts
//
// Kontrak frontend untuk endpoint workspace + workspace invitation + workspace
// member (Tahap 7).

import { apiDelete, apiGet, apiPatch, apiPost } from './client.js';

// ---------------- Workspace CRUD --------------------------------------------

export interface WorkspaceDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
  member_status: 'active' | 'suspended' | 'removed';
  created_by?: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  deleted_at?: number | null;
  server_revision: number;
  member_count?: number;
  board_count?: number;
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

export interface CreateWorkspaceInput {
  id: string;
  mutation_id: string;
  name: string;
  description: string | null;
}

export function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<{ workspace: WorkspaceDetail }> {
  return apiPost<{ workspace: WorkspaceDetail }>('/workspaces', input);
}

export function getWorkspace(
  workspaceId: string,
): Promise<{ workspace: WorkspaceDetail }> {
  return apiGet<{ workspace: WorkspaceDetail }>(`/workspaces/${workspaceId}`);
}

export interface UpdateWorkspaceInput {
  mutation_id: string;
  expected_revision: number;
  name?: string;
  description?: string | null;
}

export function updateWorkspace(
  workspaceId: string,
  input: UpdateWorkspaceInput,
): Promise<{ workspace: WorkspaceDetail }> {
  return apiPatch<{ workspace: WorkspaceDetail }>(
    `/workspaces/${workspaceId}`,
    input,
  );
}

export function archiveWorkspace(
  workspaceId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ workspace: WorkspaceDetail; message: string }> {
  return apiPost<{ workspace: WorkspaceDetail; message: string }>(
    `/workspaces/${workspaceId}/archive`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function restoreWorkspace(
  workspaceId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ workspace: WorkspaceDetail; message: string }> {
  return apiPost<{ workspace: WorkspaceDetail; message: string }>(
    `/workspaces/${workspaceId}/restore`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function deleteWorkspace(
  workspaceId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ workspace: WorkspaceDetail; message: string }> {
  return apiDelete<{ workspace: WorkspaceDetail; message: string }>(
    `/workspaces/${workspaceId}`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

// ---------------- Workspace Invitations ------------------------------------

export interface WorkspaceInvitation {
  id: string;
  workspace_id: string;
  email: string;
  role: 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  invited_by: string | null;
  accepted_by: string | null;
  created_at: number;
  updated_at: number;
  expires_at: number;
  accepted_at: number | null;
  revoked_at: number | null;
}

export function listWorkspaceInvitations(
  workspaceId: string,
  filters?: {
    status?: 'pending' | 'accepted' | 'revoked' | 'expired';
    limit?: number;
  },
): Promise<{ invitations: WorkspaceInvitation[] }> {
  const q: Record<string, string | number> = {};
  if (filters?.status) q.status = filters.status;
  if (filters?.limit) q.limit = filters.limit;
  return apiGet<{ invitations: WorkspaceInvitation[] }>(
    `/workspaces/${workspaceId}/invitations`,
    { query: Object.keys(q).length > 0 ? q : undefined },
  );
}

export interface CreateWorkspaceInvitationInput {
  id: string;
  mutation_id: string;
  email: string;
  role: 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
  expires_in_days?: number;
}

export function createWorkspaceInvitation(
  workspaceId: string,
  input: CreateWorkspaceInvitationInput,
): Promise<{ invitation: WorkspaceInvitation; message: string }> {
  return apiPost<{ invitation: WorkspaceInvitation; message: string }>(
    `/workspaces/${workspaceId}/invitations`,
    input,
  );
}

export function revokeWorkspaceInvitation(
  workspaceId: string,
  invitationId: string,
  mutationId: string,
): Promise<{ invitation: WorkspaceInvitation; message: string }> {
  return apiPost<{ invitation: WorkspaceInvitation; message: string }>(
    `/workspaces/${workspaceId}/invitations/${invitationId}/revoke`,
    { mutation_id: mutationId },
  );
}

export function acceptWorkspaceInvitation(
  invitationId: string,
  mutationId: string,
): Promise<{
  invitation: WorkspaceInvitation;
  membership: { id: string; workspace_id: string; role: string };
  message: string;
}> {
  return apiPost(
    `/invitations/workspace/${invitationId}/accept`,
    { mutation_id: mutationId },
  );
}

// ---------------- Workspace Members ---------------------------------------

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  display_name: string | null;
  email: string;
  photo_url: string | null;
  role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
  status: 'active' | 'suspended' | 'removed';
  joined_at: number;
}

export function listWorkspaceMembers(
  workspaceId: string,
): Promise<{ members: WorkspaceMember[] }> {
  return apiGet<{ members: WorkspaceMember[] }>(
    `/workspaces/${workspaceId}/members`,
  );
}

export interface UpdateWorkspaceMemberInput {
  mutation_id: string;
  role:
    | 'owner'
    | 'admin'
    | 'manager'
    | 'member'
    | 'viewer'
    | 'limited_guest';
  access_scope: 'full_workspace' | 'assigned_boards_only';
}

export function updateWorkspaceMember(
  workspaceId: string,
  userId: string,
  input: UpdateWorkspaceMemberInput,
): Promise<{ member: WorkspaceMember }> {
  return apiPatch<{ member: WorkspaceMember }>(
    `/workspaces/${workspaceId}/members/${userId}`,
    input,
  );
}

export function removeWorkspaceMember(
  workspaceId: string,
  userId: string,
  mutationId: string,
): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(
    `/workspaces/${workspaceId}/members/${userId}`,
    { mutation_id: mutationId },
  );
}
