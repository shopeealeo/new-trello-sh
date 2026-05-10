// apps/worker/src/routes/attachments.ts
//
// Public attachment API:
//   GET    /cards/:cardId/attachments
//   POST   /cards/:cardId/attachments      (multipart/form-data)
//   GET    /attachments/:attachmentId
//   GET    /attachments/:attachmentId/file  (authenticated R2 proxy)
//   DELETE /attachments/:attachmentId       (soft delete)

import { Hono } from 'hono';
import { validateDeleteAttachmentInput } from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { hasPermission } from '../permissions/permission-service.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { rateLimit } from '../http/rate-limit.js';
import { one } from '../db/d1.js';
import { parseRequestJson } from '../utils/json.js';
import {
  getAttachmentRow,
  listAttachmentsForCard,
  softDeleteAttachment,
  toAttachmentView,
} from '../media/attachment-service.js';
import { storeAndQueueAttachment } from '../media/media-upload-service.js';
import { getAttachmentObject } from '../media/r2-storage-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../media/media-idempotency.js';
import type { AttachmentView } from '../media/media-types.js';

// ---------------------------------------------------------------------------
// Card-scoped collection (/cards/:cardId/attachments)
// ---------------------------------------------------------------------------

export const cardAttachmentRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
cardAttachmentRoutes.use('*', requireFirebaseAuth());

cardAttachmentRoutes.get(
  '/:cardId/attachments',
  requirePermission('card.view', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const cardId = c.req.param('cardId');
    const rows = await listAttachmentsForCard(c.env.DB, cardId);
    const attachments = rows.map(toAttachmentView);
    const [canUpload, canModerate] = await Promise.all([
      hasPermission({
        db: c.env.DB,
        subject,
        permission: 'card.upload_attachment',
        context: { card_id: cardId },
      }),
      hasPermission({
        db: c.env.DB,
        subject,
        permission: 'attachment.moderate',
        context: { card_id: cardId },
      }),
    ]);
    return success(c, {
      attachments,
      can_upload: canUpload.allowed === true,
      can_moderate: canModerate.allowed === true,
    });
  },
);

cardAttachmentRoutes.post(
  '/:cardId/attachments',
  rateLimit({ key: 'attachment.upload', max: 30, windowMs: 60_000 }),
  requirePermission('card.upload_attachment', (c) => ({
    card_id: c.req.param('cardId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const cardId = c.req.param('cardId');

    const contentType = c.req.header('Content-Type') ?? '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      throw Errors.validation('Content-Type harus multipart/form-data.');
    }
    const form = await c.req.formData();
    const id = asString(form.get('id'));
    const mutationId = asString(form.get('mutation_id'));
    const source = asString(form.get('source')) ?? 'file';
    const caption = asString(form.get('caption'));
    const file = form.get('file');
    if (!isBlobLike(file)) {
      throw Errors.validation('Berkas tidak ditemukan dalam permintaan.');
    }
    if (!id || !mutationId) {
      throw Errors.validation('id dan mutation_id wajib disertakan.');
    }

    const card = await one<{
      board_id: string;
      workspace_id: string;
      list_id: string | null;
    }>(
      c.env.DB
        .prepare(
          `SELECT board_id, workspace_id, list_id
             FROM cards WHERE id = ? AND deleted_at IS NULL`,
        )
        .bind(cardId),
    );
    if (!card) {
      throw Errors.forbidden('Kartu tidak ditemukan atau Anda tidak memiliki akses.');
    }

    const filename =
      hasName(file) && file.name ? file.name : 'berkas.bin';
    const declaredMime =
      hasType(file) && file.type ? file.type : 'application/octet-stream';
    const bytes = new Uint8Array(await file.arrayBuffer());

    const requestHash = await hashRequestPayload({
      cardId,
      id,
      filename,
      size_bytes: bytes.byteLength,
      mime_type: declaredMime,
    });
    const guard = await beginIdempotentMutation<{ attachment: AttachmentView }>({
      db: c.env.DB,
      mutationId,
      actorId: subject.user_id,
      scope: 'attachment.upload',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const bucket = c.env.MEDIA_BUCKET;
    if (!bucket) {
      throw Errors.internal('Penyimpanan media belum dikonfigurasi.');
    }

    const attachment = await storeAndQueueAttachment({
      db: c.env.DB,
      bucket,
      env: c.env,
      workspace_id: card.workspace_id,
      board_id: card.board_id,
      card_id: cardId,
      list_id: card.list_id,
      uploaded_by: subject.user_id,
      actor_name: firebaseUser?.displayName ?? null,
      id,
      mutation_id: mutationId,
      source,
      filename,
      declared_mime_type: declaredMime,
      declared_size: bytes.byteLength,
      caption,
      bytes,
    });

    const response = {
      attachment,
      message: 'Lampiran berhasil diunggah.',
    };
    await completeIdempotentMutation(c.env.DB, mutationId, response);
    return success(c, response, 201);
  },
);

// ---------------------------------------------------------------------------
// Global attachment routes (/attachments/:attachmentId)
// ---------------------------------------------------------------------------

export const attachmentRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
attachmentRoutes.use('*', requireFirebaseAuth());

async function loadAttachmentOrForbid(
  c: import('hono').Context<{ Bindings: Env; Variables: PermissionVariables }>,
  attachmentId: string,
) {
  const row = await getAttachmentRow(c.env.DB, attachmentId);
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Lampiran tidak ditemukan atau Anda tidak memiliki akses.');
  }
  const subject = await loadPermissionSubject(c);
  const viewDecision = await hasPermission({
    db: c.env.DB,
    subject,
    permission: 'card.view',
    context: { card_id: row.card_id },
  });
  if (!viewDecision.allowed) {
    throw Errors.forbidden('Anda tidak memiliki akses ke kartu ini.');
  }
  return { row, subject };
}

attachmentRoutes.get('/:attachmentId', async (c) => {
  const attachmentId = c.req.param('attachmentId');
  const { row } = await loadAttachmentOrForbid(c, attachmentId);
  return success(c, { attachment: toAttachmentView(row) });
});

attachmentRoutes.get('/:attachmentId/file', async (c) => {
  const attachmentId = c.req.param('attachmentId');
  const { row } = await loadAttachmentOrForbid(c, attachmentId);
  if (!row.r2_object_key || row.r2_status === 'deleted') {
    if (row.canonical_url) {
      // Canonical sudah hidup di provider publik. Redirect.
      return c.redirect(row.canonical_url, 302);
    }
    throw Errors.forbidden('Lampiran tidak tersedia.');
  }
  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) {
    throw Errors.internal('Penyimpanan media belum dikonfigurasi.');
  }
  const object = await getAttachmentObject(bucket, row.r2_object_key);
  if (!object) {
    throw Errors.forbidden('Lampiran tidak tersedia.');
  }
  return new Response(object.body, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type,
      'Cache-Control': 'private, max-age=300',
      'Content-Disposition': `inline; filename="${encodeURIComponent(row.original_filename)}"`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
});

attachmentRoutes.delete('/:attachmentId', async (c) => {
  const attachmentId = c.req.param('attachmentId');
  const subject = await loadPermissionSubject(c);
  const firebaseUser = c.get('firebaseUser');
  const body = await parseRequestJson<{ mutation_id?: unknown; expected_revision?: unknown }>(c);
  const input = validateDeleteAttachmentInput(body);
  const row = await getAttachmentRow(c.env.DB, attachmentId);
  if (!row || row.deleted_at !== null) {
    throw Errors.forbidden('Lampiran tidak ditemukan atau Anda tidak memiliki akses.');
  }
  const isOwner = row.uploaded_by === subject.user_id;
  const [viewDecision, canModerateDecision, canDeleteOwnDecision] = await Promise.all([
    hasPermission({
      db: c.env.DB,
      subject,
      permission: 'card.view',
      context: { card_id: row.card_id },
    }),
    hasPermission({
      db: c.env.DB,
      subject,
      permission: 'attachment.moderate',
      context: { card_id: row.card_id },
    }),
    hasPermission({
      db: c.env.DB,
      subject,
      permission: 'attachment.delete_own',
      context: { card_id: row.card_id },
    }),
  ]);
  if (!viewDecision.allowed) {
    throw Errors.forbidden('Anda tidak memiliki akses ke kartu ini.');
  }
  const canModerate = canModerateDecision.allowed === true;
  if (!canModerate && (!isOwner || !canDeleteOwnDecision.allowed)) {
    throw Errors.forbidden('Anda hanya dapat menghapus lampiran Anda sendiri.');
  }
  const requestHash = await hashRequestPayload({
    attachmentId,
    action: 'delete',
    expected_revision: input.expected_revision,
  });
  const guard = await beginIdempotentMutation<{ attachment: AttachmentView; message: string }>({
    db: c.env.DB,
    mutationId: input.mutation_id,
    actorId: subject.user_id,
    scope: 'attachment.delete',
    requestHash,
  });
  if (guard.kind === 'replay') return success(c, guard.response);

  const updated = await softDeleteAttachment({
    db: c.env.DB,
    attachment_id: attachmentId,
    user_id: subject.user_id,
    actor_name: firebaseUser?.displayName ?? null,
    expected_revision: input.expected_revision,
    can_moderate: canModerate,
  });
  const response = {
    attachment: toAttachmentView(updated),
    message: 'Lampiran berhasil dihapus.',
  };
  await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
  return success(c, response);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BlobLike {
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function isBlobLike(value: unknown): value is BlobLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { arrayBuffer?: unknown }).arrayBuffer === 'function' &&
    typeof (value as { size?: unknown }).size === 'number'
  );
}

function hasName(value: unknown): value is { name: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

function hasType(value: unknown): value is { type: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return null;
  return value.trim().length > 0 ? value.trim() : null;
}
