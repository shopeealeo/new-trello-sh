// apps/worker/src/media/media-types.ts
//
// Tipe dan konstanta internal modul media Tahap 14.

import type { AttachmentUploadStatus } from '@new-trello/shared';

/** Ringkasan attachment yang diekspos lewat API. */
export interface AttachmentView {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  canonical_provider: 'r2' | 'imgbb' | 'imagekit' | null;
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
  /** URL proxy ter-autentikasi untuk dipakai frontend bila canonical tidak
   *  tersedia. Tidak pernah berisi URL publik R2. */
  preview_url: string | null;
}

/** Raw row yang dikembalikan oleh SELECT standar pada tabel attachments. */
export interface AttachmentRow {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  list_id: string | null;
  provider: 'imgbb' | 'imagekit';
  provider_file_id: string | null;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  url: string;
  thumbnail_url: string | null;
  visibility_scope: 'internal' | 'board_members' | 'external_visible';
  uploaded_by: string;
  created_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
  // Tahap 4.1 additions
  canonical_provider: string | null;
  canonical_url: string | null;
  source_provider: string | null;
  source_url: string | null;
  r2_object_key: string | null;
  r2_status: string | null;
  imgbb_status: string | null;
  imagekit_status: string | null;
  upload_status: string | null;
  retry_count: number;
  retry_day_index: number;
  next_retry_at: number | null;
  last_error: string | null;
  // Tambahan opsional dari JOIN users
  uploader_display_name?: string | null;
  uploader_photo_url?: string | null;
  // Caption tersimpan di metadata_json media_delivery_jobs? Tidak — kita
  // simpan terpisah di kolom virtual hasil LEFT JOIN attachment_captions view.
  caption?: string | null;
}

/** Normalisasi hasil upload ke provider. */
export interface ProviderUploadResult {
  provider: 'imgbb' | 'imagekit';
  url: string;
  thumbnail_url: string | null;
  provider_file_id: string | null;
  /** Raw sebagian yang aman disimpan (tanpa secret). */
  raw: Record<string, unknown>;
}

export class ProviderUploadError extends Error {
  readonly retryable: boolean;
  readonly httpStatus: number | null;
  readonly provider: 'imgbb' | 'imagekit';
  constructor(params: {
    provider: 'imgbb' | 'imagekit';
    message: string;
    retryable: boolean;
    httpStatus?: number | null;
  }) {
    super(params.message);
    this.name = 'ProviderUploadError';
    this.provider = params.provider;
    this.retryable = params.retryable;
    this.httpStatus = params.httpStatus ?? null;
  }
}

export const MEDIA_PROVIDER_TIMEOUT_MS = 20_000;
export const MEDIA_FETCH_USER_AGENT = 'NewTrelloWorker/1.0';
