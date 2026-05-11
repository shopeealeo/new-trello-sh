// apps/web/src/lib/api/board-api.ts
//
// Frontend API untuk board + invitation + member + permission override (Tahap 8).

import { apiDelete, apiGet, apiPatch, apiPost, apiPut, apiUpload } from './client.js';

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

export type BoardBackgroundType = 'color' | 'gradient' | 'image';

export interface BoardDetail extends BoardSummary {
  created_by: string;
  deleted_at: number | null;
  server_revision: number;
  background_type: BoardBackgroundType | null;
  background_value: string | null;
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
  background_type?: BoardBackgroundType | null;
  background_value?: string | null;
}

export function updateBoard(
  boardId: string,
  input: UpdateBoardInput,
): Promise<{ board: BoardDetail }> {
  return apiPatch<{ board: BoardDetail }>(`/boards/${boardId}`, input);
}

export function uploadBoardBackgroundImage(
  boardId: string,
  file: File,
): Promise<{ url: string }> {
  const form = new FormData();
  form.append('file', file, file.name);
  return apiUpload<{ url: string }>(`/boards/${boardId}/background-image`, form);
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


// ---------------- Kanban snapshot + Lists + Cards (Tahap 11) ---------------

export type CardStatus = 'active' | 'completed' | 'archived' | 'deleted';
export type CardPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface KanbanListRow {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  position: string;
  color?: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  deleted_at: number | null;
  server_revision: number;
}

export interface CardLabel {
  id: string;
  name: string;
  color: string;
}

export interface CardCover {
  attachment_id: string;
  canonical_url: string | null;
  thumb_url: string | null;
}

export interface KanbanCardRow {
  id: string;
  workspace_id: string;
  board_id: string;
  list_id: string;
  title: string;
  description: string | null;
  position: string;
  status: CardStatus;
  priority: CardPriority | null;
  due_at: number | null;
  completed_at: number | null;
  cover_attachment_id?: string | null;
  created_by: string;
  created_by_name?: string | null;
  created_by_photo?: string | null;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  deleted_at: number | null;
  server_revision: number;
  labels?: CardLabel[];
  attachment_count?: number;
  comment_count?: number;
  cover?: CardCover | null;
}

export interface KanbanListWithCards extends KanbanListRow {
  is_collapsed: boolean;
  card_count: number;
  cards: KanbanCardRow[];
}

export interface KanbanSnapshot {
  board: {
    id: string;
    workspace_id: string;
    name: string;
    slug: string;
    visibility: BoardVisibility;
    archived_at: number | null;
    server_revision: number;
    background_type: BoardBackgroundType | null;
    background_value: string | null;
  };
  lists: KanbanListWithCards[];
}

export function getKanban(boardId: string): Promise<KanbanSnapshot> {
  return apiGet<KanbanSnapshot>(`/boards/${boardId}/kanban`);
}

// ----- List endpoints ------------------------------------------------------

export interface CreateListInput {
  id: string;
  mutation_id: string;
  name: string;
  position: string | null;
}

export function createList(
  boardId: string,
  input: CreateListInput,
): Promise<{ list: KanbanListRow }> {
  return apiPost<{ list: KanbanListRow }>(`/boards/${boardId}/lists`, input);
}

export interface UpdateListInput {
  mutation_id: string;
  expected_revision: number;
  name?: string;
  color?: string | null;
}

export function updateList(
  listId: string,
  input: UpdateListInput,
): Promise<{ list: KanbanListRow }> {
  return apiPatch<{ list: KanbanListRow }>(`/lists/${listId}`, input);
}

export interface MoveListInput {
  mutation_id: string;
  expected_revision: number;
  position: string;
  target_board_id?: string | null;
}

export function moveList(
  listId: string,
  input: MoveListInput,
): Promise<{ list: KanbanListRow; message: string }> {
  return apiPatch<{ list: KanbanListRow; message: string }>(
    `/lists/${listId}/position`,
    input,
  );
}

export function archiveList(
  listId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ list: KanbanListRow; message: string }> {
  return apiPost<{ list: KanbanListRow; message: string }>(
    `/lists/${listId}/archive`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function restoreList(
  listId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ list: KanbanListRow; message: string }> {
  return apiPost<{ list: KanbanListRow; message: string }>(
    `/lists/${listId}/restore`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function deleteList(
  listId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ list: KanbanListRow; message: string }> {
  return apiDelete<{ list: KanbanListRow; message: string }>(
    `/lists/${listId}`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function updateListPreference(
  listId: string,
  input: { is_collapsed: boolean },
): Promise<{ preference: { list_id: string; user_id: string; is_collapsed: boolean } }> {
  return apiPatch(`/lists/${listId}/preferences`, input);
}

export function listCardsByList(
  listId: string,
): Promise<{ cards: KanbanCardRow[] }> {
  return apiGet<{ cards: KanbanCardRow[] }>(`/lists/${listId}/cards`);
}

// ----- Card endpoints ------------------------------------------------------

export interface CreateCardInput {
  id: string;
  mutation_id: string;
  title: string;
  description?: string | null;
  position?: string | null;
  priority?: CardPriority | null;
  due_at?: number | null;
}

export function createCard(
  listId: string,
  input: CreateCardInput,
): Promise<{ card: KanbanCardRow }> {
  return apiPost<{ card: KanbanCardRow }>(`/lists/${listId}/cards`, input);
}

export function getCard(cardId: string): Promise<{ card: KanbanCardRow }> {
  return apiGet<{ card: KanbanCardRow }>(`/cards/${cardId}`);
}

export interface UpdateCardInput {
  mutation_id: string;
  expected_revision: number;
  title?: string;
  description?: string | null;
  priority?: CardPriority | null;
  due_at?: number | null;
  cover_attachment_id?: string | null;
}

export function updateCard(
  cardId: string,
  input: UpdateCardInput,
): Promise<{ card: KanbanCardRow }> {
  return apiPatch<{ card: KanbanCardRow }>(`/cards/${cardId}`, input);
}

export interface MoveCardInput {
  mutation_id: string;
  expected_revision: number;
  target_list_id: string;
  position: string;
}

export function moveCard(
  cardId: string,
  input: MoveCardInput,
): Promise<{ card: KanbanCardRow; message: string }> {
  return apiPatch<{ card: KanbanCardRow; message: string }>(
    `/cards/${cardId}/move`,
    input,
  );
}

export function archiveCard(
  cardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ card: KanbanCardRow; message: string }> {
  return apiPost<{ card: KanbanCardRow; message: string }>(
    `/cards/${cardId}/archive`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function restoreCard(
  cardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ card: KanbanCardRow; message: string }> {
  return apiPost<{ card: KanbanCardRow; message: string }>(
    `/cards/${cardId}/restore`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

export function deleteCard(
  cardId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ card: KanbanCardRow; message: string }> {
  return apiDelete<{ card: KanbanCardRow; message: string }>(
    `/cards/${cardId}`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}

// ----- Archived items (Tahap 11+) ------------------------------------------

export interface ArchivedListRow {
  id: string;
  name: string;
  board_id: string;
  archived_at: number;
  server_revision: number;
  card_count: number;
}

export interface ArchivedCardRow {
  id: string;
  title: string;
  list_id: string;
  list_name: string | null;
  board_id: string;
  archived_at: number;
  server_revision: number;
}

export function getArchivedLists(
  boardId: string,
): Promise<{ lists: ArchivedListRow[] }> {
  return apiGet<{ lists: ArchivedListRow[] }>(`/boards/${boardId}/lists?archived=true`);
}

export function getArchivedCards(
  boardId: string,
): Promise<{ cards: ArchivedCardRow[] }> {
  return apiGet<{ cards: ArchivedCardRow[] }>(`/boards/${boardId}/cards?archived=true`);
}

// Move card to a different board (cross-board move)
export interface MoveCardToBoardInput {
  mutation_id: string;
  expected_revision: number;
  target_board_id: string;
  target_list_id: string;
  position: string;
}

export function moveCardToBoard(
  cardId: string,
  input: MoveCardToBoardInput,
): Promise<{ card: KanbanCardRow; message: string }> {
  return apiPatch<{ card: KanbanCardRow; message: string }>(
    `/cards/${cardId}/move`,
    {
      mutation_id: input.mutation_id,
      expected_revision: input.expected_revision,
      target_list_id: input.target_list_id,
      target_board_id: input.target_board_id,
      position: input.position,
    },
  );
}
