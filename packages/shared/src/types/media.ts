// packages/shared/src/types/media.ts
//
// Tahap 4.1 media capture, multi-provider asset tracking, routing.

import type {
  AttachmentProviderAssetStatus,
  AttachmentProviderExtended,
  LabelRouteTargetType,
  MediaCaptureItemStatus,
  MediaCaptureSessionStatus,
  MediaDeliveryJobStatus,
  MediaDeliveryJobType,
  TelegramTargetType,
} from '../enums.js';

export interface MediaCaptureSessionRow {
  id: string;
  workspace_id: string;
  board_id: string;
  list_id: string | null;
  card_id: string;
  user_id: string;
  status: MediaCaptureSessionStatus;
  opened_at: number;
  finalized_at: number | null;
  expired_at: number | null;
  /** JSON string: snapshot of the card at finalize time (title, list_id,
   *  board_id, workspace_id, labels, deep_link_uri, etc). */
  final_snapshot_json: string | null;
  created_at: number;
  updated_at: number;
}

export interface MediaCaptureItemRow {
  id: string;
  session_id: string;
  attachment_id: string;
  workspace_id: string;
  board_id: string;
  list_id: string | null;
  card_id: string;
  status: MediaCaptureItemStatus;
  created_at: number;
  finalized_at: number | null;
}

export interface AttachmentProviderAssetRow {
  id: string;
  attachment_id: string;
  provider: AttachmentProviderExtended;
  provider_file_id: string | null;
  url: string | null;
  thumbnail_url: string | null;
  bucket: string | null;
  object_key: string | null;
  content_type: string | null;
  size_bytes: number | null;
  checksum: string | null;
  status: AttachmentProviderAssetStatus;
  uploaded_at: number | null;
  deleted_at: number | null;
  error_message: string | null;
  created_at: number;
  updated_at: number;
}

export interface MediaDeliveryJobRow {
  id: string;
  attachment_id: string;
  session_id: string | null;
  workspace_id: string;
  board_id: string;
  list_id: string | null;
  card_id: string;
  job_type: MediaDeliveryJobType;
  target_type: LabelRouteTargetType | null;
  target_id: string | null;
  status: MediaDeliveryJobStatus;
  attempts_today: number;
  total_attempts: number;
  day_index: number;
  max_attempts_per_day: number;
  max_retry_days: number;
  next_retry_at: number | null;
  started_at: number | null;
  finished_at: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface TelegramTargetRow {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  target_name: string;
  target_type: TelegramTargetType;
  chat_id: string;
  enabled: 0 | 1;
  created_by: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
}

export interface LabelRouteRow {
  id: string;
  workspace_id: string;
  board_id: string | null;
  label_id: string;
  route_name: string;
  enabled: 0 | 1;
  priority: number;
  created_by: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
}

export interface LabelRouteTargetRow {
  id: string;
  route_id: string;
  target_type: LabelRouteTargetType;
  target_id: string;
  enabled: 0 | 1;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

/** Canonical JSON shape for `media_capture_sessions.final_snapshot_json`. */
export interface FinalCardSnapshot {
  card_id: string;
  workspace_id: string;
  board_id: string;
  list_id: string | null;
  title: string;
  list_name: string | null;
  board_name: string | null;
  labels: Array<{ id: string; name: string; color_hex: string | null }>;
  uploader: {
    user_id: string;
    display_name: string | null;
  };
  deep_link_uri: string;
  finalized_at: number;
}
