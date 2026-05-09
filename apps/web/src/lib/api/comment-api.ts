// apps/web/src/lib/api/comment-api.ts

import { apiDelete, apiGet, apiPatch, apiPost } from './client.js';

export type CommentVisibilityScope =
  | 'internal'
  | 'board_members'
  | 'external_visible';

export interface CommentRow {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  body: string;
  visibility_scope: CommentVisibilityScope;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
  author_display_name: string | null;
  author_photo_url: string | null;
}

export interface ListCardCommentsResponse {
  comments: CommentRow[];
  can_moderate: boolean;
  can_comment: boolean;
}

export function listCardComments(
  cardId: string,
): Promise<ListCardCommentsResponse> {
  return apiGet<ListCardCommentsResponse>(`/cards/${cardId}/comments`);
}

export interface CreateCardCommentInput {
  id: string;
  mutation_id: string;
  body: string;
  visibility_scope?: CommentVisibilityScope;
}

export function createCardComment(
  cardId: string,
  input: CreateCardCommentInput,
): Promise<{ comment: CommentRow; message: string }> {
  return apiPost<{ comment: CommentRow; message: string }>(
    `/cards/${cardId}/comments`,
    input,
  );
}

export interface UpdateCommentInput {
  mutation_id: string;
  expected_revision: number;
  body: string;
  visibility_scope?: CommentVisibilityScope;
}

export function updateComment(
  commentId: string,
  input: UpdateCommentInput,
): Promise<{ comment: CommentRow; message: string }> {
  return apiPatch<{ comment: CommentRow; message: string }>(
    `/comments/${commentId}`,
    input,
  );
}

export function deleteComment(
  commentId: string,
  mutationId: string,
  expectedRevision: number,
): Promise<{ comment: CommentRow; message: string }> {
  return apiDelete<{ comment: CommentRow; message: string }>(
    `/comments/${commentId}`,
    { mutation_id: mutationId, expected_revision: expectedRevision },
  );
}
