// apps/worker/src/routes/boards.ts
//
// Board CRUD + lifecycle. Board listing for a workspace lives under
// /workspaces/:workspaceId/boards while detail/mutation lives under /boards/:id
// because board_id is globally unique.

import { Hono } from 'hono';
import {
  validateBoardLifecycleInput,
  validateCreateBoardRequest,
  validateUpdateBoardRequest,
} from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { parseRequestJson } from '../utils/json.js';
import {
  archiveBoard,
  createBoard,
  getBoardDetail,
  listBoardsForWorkspace,
  restoreBoard,
  softDeleteBoard,
  updateBoard,
} from '../boards/board-service.js';
import {
  beginIdempotentMutation,
  completeIdempotentMutation,
  hashRequestPayload,
} from '../boards/board-idempotency.js';
import { uploadToImgBB } from '../media/imgbb-service.js';
import { uploadToImageKit } from '../media/imagekit-service.js';
import { ProviderUploadError } from '../media/media-types.js';
import { looksLikeDeclaredImage } from '../media/media-validation.js';

export const workspaceScopedBoardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
workspaceScopedBoardRoutes.use('*', requireFirebaseAuth());

// GET /workspaces/:workspaceId/boards
workspaceScopedBoardRoutes.get(
  '/:workspaceId/boards',
  requirePermission('workspace.view', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const includeArchived = c.req.query('include_archived') === 'true';
    const boards = await listBoardsForWorkspace(
      c.env.DB, subject.user_id, c.req.param('workspaceId'),
      { includeArchived },
    );
    return success(c, { boards });
  },
);

// POST /workspaces/:workspaceId/boards
workspaceScopedBoardRoutes.post(
  '/:workspaceId/boards',
  requirePermission('workspace.create_board', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateCreateBoardRequest(await parseRequestJson(c));
    const workspaceId = c.req.param('workspaceId');

    const requestHash = await hashRequestPayload({
      workspaceId, id: input.id, name: input.name,
      description: input.description, visibility: input.visibility,
      position: input.position,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.create',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await createBoard({
      db: c.env.DB,
      workspaceId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: {
        id: input.id,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        position: input.position,
      },
    });
    const response = { board };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response, 201);
  },
);

// --- /boards/:boardId routes ----------------------------------------------

export const boardRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardRoutes.use('*', requireFirebaseAuth());

boardRoutes.get(
  '/:boardId',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const board = await getBoardDetail(c.env.DB, subject.user_id, c.req.param('boardId'));
    if (!board) {
      throw Errors.forbidden('Papan tidak ditemukan atau Anda tidak memiliki akses.');
    }
    return success(c, { board });
  },
);

boardRoutes.patch(
  '/:boardId',
  requirePermission('board.update', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateUpdateBoardRequest(await parseRequestJson(c));
    const boardId = c.req.param('boardId');

    const requestHash = await hashRequestPayload({
      boardId,
      name: input.name ?? null,
      description: input.description ?? null,
      visibility: input.visibility ?? null,
      background_type: input.background_type ?? null,
      background_value: input.background_value ?? null,
      expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.update',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const updateInput: {
      name?: string;
      description?: string | null;
      visibility?: 'workspace' | 'private' | 'assigned_only';
      background_type?: 'color' | 'gradient' | 'image' | null;
      background_value?: string | null;
      expected_revision: number;
    } = { expected_revision: input.expected_revision };
    if (input.name !== undefined) updateInput.name = input.name;
    if (input.description !== undefined) updateInput.description = input.description;
    if (input.visibility !== undefined) updateInput.visibility = input.visibility;
    if (input.background_type !== undefined) {
      updateInput.background_type = input.background_type;
      updateInput.background_value = input.background_value ?? null;
    }

    const board = await updateBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      input: updateInput,
    });
    const response = { board };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.post(
  '/:boardId/archive',
  requirePermission('board.archive', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'archive', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.archive',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await archiveBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil diarsipkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.post(
  '/:boardId/restore',
  requirePermission('board.restore', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'restore', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.restore',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await restoreBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil dipulihkan.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

boardRoutes.delete(
  '/:boardId',
  requirePermission('board.delete', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const firebaseUser = c.get('firebaseUser');
    const input = validateBoardLifecycleInput(await parseRequestJson(c));
    const boardId = c.req.param('boardId');
    const requestHash = await hashRequestPayload({
      boardId, action: 'delete', expected_revision: input.expected_revision,
    });
    const guard = await beginIdempotentMutation<{ board: unknown }>({
      db: c.env.DB,
      mutationId: input.mutation_id,
      actorId: subject.user_id,
      scope: 'board.delete',
      requestHash,
    });
    if (guard.kind === 'replay') return success(c, guard.response);

    const board = await softDeleteBoard({
      db: c.env.DB,
      boardId,
      userId: subject.user_id,
      actorName: firebaseUser?.displayName ?? null,
      expectedRevision: input.expected_revision,
    });
    const response = { board, message: 'Papan berhasil dihapus.' };
    await completeIdempotentMutation(c.env.DB, input.mutation_id, response);
    return success(c, response);
  },
);

// POST /boards/:boardId/background-image — upload gambar latar papan via ImgBB
const BG_IMAGE_MAX_SIZE = 5 * 1024 * 1024; // 5 MB
const BG_IMAGE_ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

interface BgBlobLike {
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}
function isBgBlobLike(value: unknown): value is BgBlobLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { arrayBuffer?: unknown }).arrayBuffer === 'function' &&
    typeof (value as { size?: unknown }).size === 'number'
  );
}
function hasBgType(value: unknown): value is { type: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

boardRoutes.post(
  '/:boardId/background-image',
  requirePermission('board.update', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const boardId = c.req.param('boardId');

    const contentType = c.req.header('content-type') ?? '';
    if (!contentType.includes('multipart/form-data')) {
      throw Errors.validation('Permintaan harus berupa multipart/form-data.');
    }

    const formData = await c.req.formData();
    const file = formData.get('file');
    if (!isBgBlobLike(file)) {
      throw Errors.validation('Berkas gambar wajib disertakan.');
    }

    // Validate MIME
    const mime = hasBgType(file) && file.type ? file.type : 'application/octet-stream';
    if (!BG_IMAGE_ALLOWED_MIMES.includes(mime as (typeof BG_IMAGE_ALLOWED_MIMES)[number])) {
      throw Errors.validation('Tipe gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.');
    }

    // Validate size
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0) {
      throw Errors.validation('Berkas gambar tidak boleh kosong.');
    }
    if (bytes.byteLength > BG_IMAGE_MAX_SIZE) {
      throw Errors.validation('Ukuran gambar melebihi batas maksimum 5 MB.');
    }

    // Magic bytes check
    if (!looksLikeDeclaredImage(bytes, mime)) {
      throw Errors.validation('Berkas tidak terlihat seperti gambar yang valid.');
    }

    const filename = `board-bg-${boardId.replace(/[^A-Za-z0-9-]/g, '_').slice(0, 32)}-${Date.now()}.${mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'gif'}`;
    const blob = new Blob([bytes], { type: mime });

    const imgbbUrl = c.env.IMGBB_UPLOAD_URL ?? 'https://api.imgbb.com/1/upload';
    const imagekitUrl = c.env.IMAGEKIT_UPLOAD_URL ?? 'https://upload.imagekit.io/api/v1/files/upload';

    let canonicalUrl: string | null = null;

    // Try ImgBB first
    try {
      const result = await uploadToImgBB({
        fileBlob: blob,
        filename,
        env: c.env,
        uploadUrl: imgbbUrl,
      });
      canonicalUrl = result.url;
    } catch (err) {
      if (err instanceof ProviderUploadError) {
        console.warn('[board-bg] ImgBB failed, trying ImageKit:', err.message);
      } else {
        throw err;
      }
    }

    // Fallback to ImageKit
    if (!canonicalUrl) {
      try {
        const result = await uploadToImageKit({
          fileBlob: blob,
          filename,
          env: c.env,
          uploadUrl: imagekitUrl,
        });
        canonicalUrl = result.url;
      } catch (err) {
        if (err instanceof ProviderUploadError) {
          throw Errors.badGateway(
            'Layanan unggah gambar sedang tidak tersedia. Silakan coba lagi nanti.',
          );
        }
        throw err;
      }
    }

    if (!canonicalUrl) {
      throw Errors.internal('Unggahan gambar gagal tanpa pesan kesalahan.');
    }

    return success(c, { url: canonicalUrl });
  },
);
