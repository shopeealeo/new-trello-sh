// apps/worker/src/media/media-upload-service.ts
//
// Orkestrasi upload: baca multipart, validasi ulang, tulis R2, insert
// attachments + media_delivery_jobs + activity + outbox dalam satu batch.

import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { batch, one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import {
  buildEnqueueJobStatement,
  type MediaJobType,
} from './media-job-service.js';
import {
  buildAttachmentObjectKey,
  putAttachmentObject,
} from './r2-storage-service.js';
import {
  deepLinkForAttachment,
  buildInsertAttachmentStatement,
  getAttachmentRow,
  toAttachmentView,
} from './attachment-service.js';
import type { AttachmentView } from './media-types.js';
import {
  loadMediaConfig,
  looksLikeDeclaredImage,
  normalizeMultipartInputs,
} from './media-validation.js';
import type { Env } from '../env.js';

export interface UploadAttachmentParams {
  db: D1Database;
  bucket: R2Bucket;
  env: Env;
  workspace_id: string;
  board_id: string;
  card_id: string;
  list_id: string | null;
  uploaded_by: string;
  actor_name: string | null;
  id: string;
  mutation_id: string;
  source: string | null;
  filename: string | null;
  declared_mime_type: string | null;
  declared_size: number;
  caption: string | null;
  bytes: Uint8Array;
}

export async function storeAndQueueAttachment(
  params: UploadAttachmentParams,
): Promise<AttachmentView> {
  const config = loadMediaConfig(params.env);
  const normalized = normalizeMultipartInputs({
    id: params.id,
    mutation_id: params.mutation_id,
    source: params.source,
    filename: params.filename,
    declaredMimeType: params.declared_mime_type,
    declaredSize: params.declared_size,
    caption: params.caption,
    config,
  });
  if (params.bytes.byteLength !== normalized.size_bytes) {
    throw Errors.validation('Ukuran berkas tidak sesuai dengan data.');
  }
  if (!looksLikeDeclaredImage(params.bytes, normalized.mime_type)) {
    throw Errors.validation('Berkas tidak valid.');
  }
  const existing = await one<{ id: string }>(
    params.db.prepare('SELECT id FROM attachments WHERE id = ?').bind(params.id),
  );
  if (existing) {
    throw Errors.conflict('Lampiran dengan ID tersebut sudah ada.');
  }

  const objectKey = buildAttachmentObjectKey({
    workspaceId: params.workspace_id,
    boardId: params.board_id,
    cardId: params.card_id,
    attachmentId: params.id,
    filename: normalized.filename,
  });

  // Tulis berkas ke R2 LEBIH DULU. Jika gagal, kita tidak menyentuh D1.
  await putAttachmentObject(params.bucket, {
    key: objectKey,
    body: params.bytes,
    contentType: normalized.mime_type,
    metadata: {
      attachment_id: params.id,
      workspace_id: params.workspace_id,
      board_id: params.board_id,
      card_id: params.card_id,
      uploaded_by: params.uploaded_by,
      mutation_id: params.mutation_id,
    },
  });

  const insertAttachment = buildInsertAttachmentStatement(params.db, {
    id: params.id,
    workspace_id: params.workspace_id,
    board_id: params.board_id,
    card_id: params.card_id,
    list_id: params.list_id,
    uploaded_by: params.uploaded_by,
    filename: normalized.filename,
    mime_type: normalized.mime_type,
    size_bytes: normalized.size_bytes,
    r2_object_key: objectKey,
  });

  const now = Date.now();
  const providerAssetId = crypto.randomUUID();
  const insertProviderAsset = params.db
    .prepare(
      `INSERT INTO attachment_provider_assets (
         id, attachment_id, provider, provider_file_id, url, thumbnail_url,
         bucket, object_key, content_type, size_bytes, checksum, status,
         uploaded_at, deleted_at, error_message, created_at, updated_at
       ) VALUES (?, ?, 'r2', NULL, NULL, NULL, ?, ?, ?, ?, NULL, 'stored',
         ?, NULL, NULL, ?, ?)`,
    )
    .bind(
      providerAssetId,
      params.id,
      params.env.R2_BUCKET_NAME ?? 'MEDIA_BUCKET',
      objectKey,
      normalized.mime_type,
      normalized.size_bytes,
      now,
      now,
      now,
    );

  const primaryJob: MediaJobType =
    config.primaryProvider === 'imgbb' ? 'upload_to_imgbb' : 'upload_to_imagekit';
  const enqueuePrimaryJob = buildEnqueueJobStatement(params.db, {
    attachment_id: params.id,
    workspace_id: params.workspace_id,
    board_id: params.board_id,
    card_id: params.card_id,
    list_id: params.list_id,
    job_type: primaryJob,
    max_attempts_per_day: config.maxAttemptsPerDay,
    max_retry_days: config.maxRetryDays,
  });

  const activity = buildActivityLogInsert(params.db, {
    workspace_id: params.workspace_id,
    board_id: params.board_id,
    entity_type: 'attachment',
    entity_id: params.id,
    actor_id: params.uploaded_by,
    action_type: 'attachment.created',
    category: 'attachments',
    summary: `${params.actor_name ?? 'Pengguna'} menambahkan lampiran pada kartu.`,
    metadata_json: JSON.stringify({
      card_id: params.card_id,
      filename: normalized.filename,
      mime_type: normalized.mime_type,
      size_bytes: normalized.size_bytes,
      source: normalized.source,
    }),
    visibility_scope: 'board_members',
    deep_link_uri: deepLinkForAttachment({
      workspace_id: params.workspace_id,
      board_id: params.board_id,
      card_id: params.card_id,
    }),
  });

  const outbox = buildRealtimeOutboxInsert(params.db, {
    workspace_id: params.workspace_id,
    board_id: params.board_id,
    entity_type: 'attachment',
    entity_id: params.id,
    action: 'created',
    payload: {
      attachment_id: params.id,
      card_id: params.card_id,
      upload_status: 'available_r2',
      source_provider: 'r2',
    },
    after: {
      upload_status: 'available_r2',
      canonical_provider: 'r2',
      canonical_url: null,
      thumbnail_url: null,
      filename: normalized.filename,
      size_bytes: normalized.size_bytes,
      mime_type: normalized.mime_type,
    },
    actor_id: params.uploaded_by,
    actor_name: params.actor_name,
    server_revision: 1,
    mutation_id: params.mutation_id,
    deep_link_uri: deepLinkForAttachment({
      workspace_id: params.workspace_id,
      board_id: params.board_id,
      card_id: params.card_id,
    }),
  });

  // Auto-set cover jika ini image — selalu override cover lama.
  const isImage = normalized.mime_type.startsWith('image/');
  const updateCardCover = isImage
    ? params.db
        .prepare(
          'UPDATE cards SET cover_attachment_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL',
        )
        .bind(params.id, now, params.card_id)
    : null;

  const batchStatements = [
    insertAttachment,
    insertProviderAsset,
    enqueuePrimaryJob,
    activity,
    outbox,
  ];
  if (updateCardCover) batchStatements.push(updateCardCover);

  await batch(params.db, batchStatements);

  const row = await getAttachmentRow(params.db, params.id);
  if (!row) throw Errors.internal('Gagal memuat ulang lampiran.');
  return toAttachmentView(row);
}
