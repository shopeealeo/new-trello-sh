// apps/worker/src/media/attachment-service.ts
//
// CRUD tipis untuk attachments + helpers yang membentuk `AttachmentView`
// sebagai representasi yang diekspos ke frontend. Modul ini menjaga kontrak
// permission (view / delete / moderate) tetap konsisten.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { all, batch, one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import { nowMillis } from '../utils/time.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import type { AttachmentRow, AttachmentView } from './media-types.js';
import type { AttachmentUploadStatus } from '@new-trello/shared';

const BASE_SELECT = `
  SELECT a.id, a.workspace_id, a.board_id, a.card_id, a.list_id,
         a.provider, a.provider_file_id, a.original_filename, a.mime_type,
         a.size_bytes, a.url, a.thumbnail_url, a.visibility_scope,
         a.uploaded_by, a.created_at, a.deleted_at, a.deleted_by,
         a.server_revision,
         a.canonical_provider, a.canonical_url,
         a.source_provider, a.source_url,
         a.r2_object_key, a.r2_status, a.imgbb_status, a.imagekit_status,
         a.upload_status, a.retry_count, a.retry_day_index,
         a.next_retry_at, a.last_error,
         u.display_name AS uploader_display_name,
         u.photo_url   AS uploader_photo_url
    FROM attachments a
    LEFT JOIN users u ON u.id = a.uploaded_by
`;

export function deepLinkForAttachment(row: {
  workspace_id: string;
  board_id: string;
  card_id: string;
}): string {
  return `/app/workspaces/${row.workspace_id}/boards/${row.board_id}?card=${row.card_id}`;
}

function normalizeUploadStatus(raw: string | null): AttachmentUploadStatus {
  switch (raw) {
    case 'pending':
    case 'available_r2':
    case 'available_imgbb':
    case 'available_imagekit':
    case 'failed_final':
    case 'deleted':
      return raw;
    default:
      return 'pending';
  }
}

export function toAttachmentView(row: AttachmentRow): AttachmentView {
  const canonicalProvider =
    row.canonical_provider === 'r2' ||
    row.canonical_provider === 'imgbb' ||
    row.canonical_provider === 'imagekit'
      ? (row.canonical_provider as AttachmentView['canonical_provider'])
      : null;
  const sourceProvider =
    row.source_provider === 'imgbb' || row.source_provider === 'imagekit'
      ? (row.source_provider as AttachmentView['source_provider'])
      : 'r2';

  const uploadStatus: AttachmentUploadStatus = normalizeUploadStatus(
    row.upload_status,
  );

  const preview_url = `/attachments/${row.id}/file`;
  const canonical_url =
    canonicalProvider === 'imgbb' || canonicalProvider === 'imagekit'
      ? row.canonical_url
      : null;

  return {
    id: row.id,
    workspace_id: row.workspace_id,
    board_id: row.board_id,
    card_id: row.card_id,
    filename: row.original_filename,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
    canonical_provider: canonicalProvider,
    canonical_url,
    thumbnail_url: row.thumbnail_url,
    source_provider: sourceProvider,
    r2_object_key: row.r2_object_key,
    r2_status: row.r2_status,
    imgbb_status: row.imgbb_status,
    imagekit_status: row.imagekit_status,
    upload_status: uploadStatus,
    visibility_scope: row.visibility_scope,
    uploaded_by: row.uploaded_by,
    uploaded_by_display_name: row.uploader_display_name ?? null,
    uploaded_by_photo_url: row.uploader_photo_url ?? null,
    caption: row.caption ?? null,
    created_at: row.created_at,
    deleted_at: row.deleted_at,
    server_revision: row.server_revision,
    retry_count: row.retry_count,
    retry_day_index: row.retry_day_index,
    next_retry_at: row.next_retry_at,
    last_error: row.last_error,
    preview_url,
  };
}

export async function getAttachmentRow(
  db: D1Database,
  attachmentId: string,
): Promise<AttachmentRow | null> {
  return one<AttachmentRow>(
    db.prepare(`${BASE_SELECT} WHERE a.id = ?`).bind(attachmentId),
  );
}

export async function listAttachmentsForCard(
  db: D1Database,
  cardId: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<AttachmentRow[]> {
  const where = opts.includeDeleted
    ? 'a.card_id = ?'
    : 'a.card_id = ? AND a.deleted_at IS NULL';
  return all<AttachmentRow>(
    db
      .prepare(
        `${BASE_SELECT} WHERE ${where} ORDER BY a.created_at ASC, a.id ASC`,
      )
      .bind(cardId),
  );
}

export interface InsertAttachmentInput {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  list_id: string | null;
  uploaded_by: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  r2_object_key: string;
  visibility_scope?: 'internal' | 'board_members' | 'external_visible';
  caption?: string | null;
}

/** Membuat baris attachments baru dengan kolom-kolom R2 sebagai source
 *  sementara. Kolom legacy `provider`/`url`/`thumbnail_url` tetap diisi
 *  dengan placeholder yang valid untuk CHECK constraint Tahap 4. */
export function buildInsertAttachmentStatement(
  db: D1Database,
  input: InsertAttachmentInput,
): D1PreparedStatement {
  const now = nowMillis();
  const visibility = input.visibility_scope ?? 'board_members';
  return db
    .prepare(
      `INSERT INTO attachments (
         id, workspace_id, board_id, card_id, list_id,
         provider, provider_file_id, original_filename, mime_type,
         size_bytes, url, thumbnail_url, visibility_scope,
         uploaded_by, created_at, server_revision,
         canonical_provider, canonical_url,
         source_provider, source_url,
         r2_object_key, r2_status, imgbb_status, imagekit_status,
         upload_status, retry_count, retry_day_index,
         next_retry_at, last_error, checksum
       ) VALUES (
         ?, ?, ?, ?, ?,
         'imgbb', NULL, ?, ?,
         ?, '', NULL, ?,
         ?, ?, 1,
         'r2', NULL,
         'r2', NULL,
         ?, 'stored', 'pending', 'pending',
         'available_r2', 0, 0,
         NULL, NULL, NULL
       )`,
    )
    .bind(
      input.id,
      input.workspace_id,
      input.board_id,
      input.card_id,
      input.list_id,
      input.filename,
      input.mime_type,
      input.size_bytes,
      visibility,
      input.uploaded_by,
      now,
      input.r2_object_key,
    );
}

export interface UpdateCanonicalInput {
  attachment_id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  canonical_provider: 'imgbb' | 'imagekit';
  canonical_url: string;
  thumbnail_url: string | null;
  provider_file_id: string | null;
  next_r2_status: 'ready_to_delete' | 'deleted';
  actor_id: string | null;
  actor_name: string | null;
}

export async function applyCanonicalUpdate(
  db: D1Database,
  input: UpdateCanonicalInput,
): Promise<void> {
  const now = nowMillis();
  const uploadStatus: AttachmentUploadStatus =
    input.canonical_provider === 'imgbb'
      ? 'available_imgbb'
      : 'available_imagekit';
  const statement = db
    .prepare(
      `UPDATE attachments
          SET canonical_provider = ?,
              canonical_url = ?,
              thumbnail_url = COALESCE(?, thumbnail_url),
              provider = ?,
              provider_file_id = COALESCE(?, provider_file_id),
              url = ?,
              upload_status = ?,
              ${input.canonical_provider === 'imgbb' ? 'imgbb_status' : 'imagekit_status'} = 'success',
              r2_status = ?,
              server_revision = server_revision + 1,
              last_error = NULL
        WHERE id = ?`,
    )
    .bind(
      input.canonical_provider,
      input.canonical_url,
      input.thumbnail_url,
      input.canonical_provider,
      input.provider_file_id,
      input.canonical_url,
      uploadStatus,
      input.next_r2_status,
      input.attachment_id,
    );
  const activity = buildActivityLogInsert(db, {
    workspace_id: input.workspace_id,
    board_id: input.board_id,
    entity_type: 'attachment',
    entity_id: input.attachment_id,
    actor_id: input.actor_id,
    action_type: 'attachment.provider_canonicalized',
    category: 'attachments',
    summary: `Lampiran pada kartu tersedia dari ${input.canonical_provider.toUpperCase()}.`,
    metadata_json: JSON.stringify({
      canonical_provider: input.canonical_provider,
      upload_status: uploadStatus,
    }),
    visibility_scope: 'board_members',
    deep_link_uri: deepLinkForAttachment({
      workspace_id: input.workspace_id,
      board_id: input.board_id,
      card_id: input.card_id,
    }),
  });
  const outbox = buildRealtimeOutboxInsert(db, {
    workspace_id: input.workspace_id,
    board_id: input.board_id,
    entity_type: 'attachment',
    entity_id: input.attachment_id,
    action: 'updated',
    payload: {
      attachment_id: input.attachment_id,
      card_id: input.card_id,
      canonical_provider: input.canonical_provider,
      canonical_url: input.canonical_url,
      upload_status: uploadStatus,
    },
    after: {
      upload_status: uploadStatus,
      canonical_provider: input.canonical_provider,
      canonical_url: input.canonical_url,
      thumbnail_url: input.thumbnail_url,
      r2_status: input.next_r2_status,
    },
    actor_id: input.actor_id,
    actor_name: input.actor_name,
    server_revision: null,
    deep_link_uri: deepLinkForAttachment({
      workspace_id: input.workspace_id,
      board_id: input.board_id,
      card_id: input.card_id,
    }),
  });
  await batch(db, [statement, activity, outbox]);
  void now;
}

export async function markR2Deleted(
  db: D1Database,
  attachmentId: string,
): Promise<void> {
  await batch(db, [
    db
      .prepare(
        `UPDATE attachments
            SET r2_status = 'deleted', r2_object_key = NULL,
                server_revision = server_revision + 1
          WHERE id = ?`,
      )
      .bind(attachmentId),
  ]);
}

export async function markUploadFailure(
  db: D1Database,
  params: {
    attachment_id: string;
    provider: 'imgbb' | 'imagekit';
    error: string;
    final: boolean;
  },
): Promise<void> {
  const column = params.provider === 'imgbb' ? 'imgbb_status' : 'imagekit_status';
  const statusValue = params.final ? 'failed_final' : 'failed';
  await batch(db, [
    db
      .prepare(
        `UPDATE attachments
            SET ${column} = ?,
                last_error = ?,
                retry_count = retry_count + 1,
                upload_status = CASE WHEN ? = 'failed_final' THEN 'failed_final' ELSE upload_status END
          WHERE id = ?`,
      )
      .bind(statusValue, params.error.slice(0, 500), statusValue, params.attachment_id),
  ]);
}

export interface SoftDeleteAttachmentParams {
  db: D1Database;
  attachment_id: string;
  user_id: string;
  actor_name: string | null;
  expected_revision: number;
  can_moderate: boolean;
}

export async function softDeleteAttachment(
  params: SoftDeleteAttachmentParams,
): Promise<AttachmentRow> {
  const before = await getAttachmentRow(params.db, params.attachment_id);
  if (!before || before.deleted_at !== null) {
    throw Errors.forbidden('Lampiran tidak ditemukan atau Anda tidak memiliki akses.');
  }
  if (before.server_revision !== params.expected_revision) {
    throw Errors.conflict('Lampiran sudah diperbarui oleh pengguna lain.');
  }
  if (!params.can_moderate && before.uploaded_by !== params.user_id) {
    throw Errors.forbidden('Anda hanya dapat menghapus lampiran Anda sendiri.');
  }
  const now = nowMillis();
  const statement = params.db
    .prepare(
      `UPDATE attachments
          SET deleted_at = ?,
              deleted_by = ?,
              server_revision = server_revision + 1,
              upload_status = 'deleted'
        WHERE id = ? AND server_revision = ?`,
    )
    .bind(now, params.user_id, params.attachment_id, params.expected_revision);
  const activity = buildActivityLogInsert(params.db, {
    workspace_id: before.workspace_id,
    board_id: before.board_id,
    entity_type: 'attachment',
    entity_id: before.id,
    actor_id: params.user_id,
    action_type: 'attachment.deleted',
    category: 'deletions',
    summary: `${params.actor_name ?? 'Pengguna'} menghapus lampiran dari kartu.`,
    metadata_json: JSON.stringify({
      filename: before.original_filename,
      card_id: before.card_id,
    }),
    visibility_scope: 'board_members',
    deep_link_uri: deepLinkForAttachment(before),
  });
  const outbox = buildRealtimeOutboxInsert(params.db, {
    workspace_id: before.workspace_id,
    board_id: before.board_id,
    entity_type: 'attachment',
    entity_id: before.id,
    action: 'deleted',
    payload: {
      attachment_id: before.id,
      card_id: before.card_id,
    },
    before: {
      upload_status: before.upload_status,
      canonical_provider: before.canonical_provider,
    },
    after: { upload_status: 'deleted' },
    actor_id: params.user_id,
    actor_name: params.actor_name,
    server_revision: before.server_revision + 1,
    deep_link_uri: deepLinkForAttachment(before),
  });
  // Jika attachment ini sedang jadi cover, clear cover_attachment_id dari card.
  const clearCardCover = params.db
    .prepare(
      'UPDATE cards SET cover_attachment_id = NULL, updated_at = ? WHERE id = ? AND cover_attachment_id = ?',
    )
    .bind(now, before.card_id, params.attachment_id);
  await batch(params.db, [statement, activity, outbox, clearCardCover]);
  const refreshed = await getAttachmentRow(params.db, params.attachment_id);
  if (!refreshed) throw Errors.internal('Gagal memuat ulang lampiran.');
  return refreshed;
}
