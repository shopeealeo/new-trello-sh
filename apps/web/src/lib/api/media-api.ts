// apps/web/src/lib/api/media-api.ts
//
// Client untuk endpoint lampiran kartu Tahap 14.

import {
  apiDelete,
  apiGet,
  apiUpload,
  buildAbsoluteApiUrl,
  createMutationId,
} from './client.js';

export type AttachmentUploadStatus =
  | 'pending'
  | 'available_r2'
  | 'available_imgbb'
  | 'available_imagekit'
  | 'failed_final'
  | 'deleted';

export type AttachmentCanonicalProvider = 'r2' | 'imgbb' | 'imagekit' | null;

export interface AttachmentItem {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  canonical_provider: AttachmentCanonicalProvider;
  canonical_url: string | null;
  thumbnail_url: string | null;
  source_provider: 'r2' | 'imgbb' | 'imagekit';
  r2_object_key: string | null;
  r2_status: string | null;
  imgbb_status: string | null;
  imagekit_status: string | null;
  upload_status: AttachmentUploadStatus;
  visibility_scope: 'internal' | 'board_members' | 'external_visible';
  uploaded_by: string;
  uploaded_by_display_name: string | null;
  uploaded_by_photo_url: string | null;
  caption: string | null;
  created_at: number;
  deleted_at: number | null;
  server_revision: number;
  retry_count: number;
  retry_day_index: number;
  next_retry_at: number | null;
  last_error: string | null;
  preview_url: string | null;
}

export interface CardAttachmentsResponse {
  attachments: AttachmentItem[];
  can_upload: boolean;
  can_moderate: boolean;
}

export interface UploadAttachmentInput {
  file: File | Blob;
  filename: string;
  source: 'file' | 'camera';
  caption?: string;
  /** Opsional: gunakan nilai yang sudah dibuat store. */
  id?: string;
  mutation_id?: string;
}

export interface UploadAttachmentResponse {
  attachment: AttachmentItem;
  message: string;
}

export interface DeleteAttachmentResponse {
  attachment: AttachmentItem;
  message: string;
}

export function listCardAttachments(
  cardId: string,
): Promise<CardAttachmentsResponse> {
  return apiGet(`/cards/${cardId}/attachments`);
}

export function uploadCardAttachment(
  cardId: string,
  input: UploadAttachmentInput,
): Promise<UploadAttachmentResponse> {
  const id = input.id ?? createMutationId();
  const mutationId = input.mutation_id ?? createMutationId();
  const form = new FormData();
  form.append('id', id);
  form.append('mutation_id', mutationId);
  form.append('source', input.source);
  if (input.caption && input.caption.trim().length > 0) {
    form.append('caption', input.caption.trim());
  }
  form.append('file', input.file, input.filename);
  return apiUpload<UploadAttachmentResponse>(
    `/cards/${cardId}/attachments`,
    form,
  );
}

export function getAttachment(attachmentId: string): Promise<{ attachment: AttachmentItem }> {
  return apiGet(`/attachments/${attachmentId}`);
}

/** URL absolut untuk proxy file yang ter-autentikasi. Bearer token
 *  ditambahkan oleh client via apiGet. */
export function getAttachmentFileUrl(attachmentId: string): string {
  return buildAbsoluteApiUrl(`/attachments/${attachmentId}/file`);
}

export function deleteAttachment(
  attachmentId: string,
  params: { mutation_id: string; expected_revision: number },
): Promise<DeleteAttachmentResponse> {
  return apiDelete(`/attachments/${attachmentId}`, params);
}
