// apps/worker/src/routes/profile.ts
//
// Profil user: ubah nama tampilan + upload foto avatar.
//   PATCH /profile           — update display_name
//   POST  /profile/avatar    — multipart upload foto (ImgBB → ImageKit fallback)
//   DELETE /profile/avatar   — kembali ke inisial (clear photo_url)

import { Hono } from 'hono';
import { validateUpdateOwnProfileInput } from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth, type AuthVariables } from '../auth/auth-middleware.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { rateLimit } from '../http/rate-limit.js';
import { parseRequestJson } from '../utils/json.js';
import { one } from '../db/d1.js';
import {
  updateOwnDisplayName,
  updateOwnPhotoUrl,
} from '../profile/profile-service.js';
import {
  AVATAR_MAX_SIZE_BYTES,
  uploadAvatar,
} from '../profile/avatar-upload-service.js';

export const profileRoutes = new Hono<{
  Bindings: Env;
  Variables: AuthVariables;
}>();

profileRoutes.use('*', requireFirebaseAuth());

async function loadUserIdFromToken(
  c: import('hono').Context<{ Bindings: Env; Variables: AuthVariables }>,
): Promise<string> {
  const fb = c.get('firebaseUser');
  if (!fb) throw Errors.unauthorized();
  const row = await one<{ id: string }>(
    c.env.DB
      .prepare(
        `SELECT id FROM users
          WHERE (firebase_uid = ? OR email = ?)
            AND status = 'active'
          LIMIT 1`,
      )
      .bind(fb.firebaseUid, fb.email),
  );
  if (!row) throw Errors.sessionNotInitialized();
  return row.id;
}

// ---------------------------------------------------------------------------
// PATCH /profile — ubah display_name
// ---------------------------------------------------------------------------

profileRoutes.patch(
  '/',
  rateLimit({ key: 'profile.update', max: 20, windowMs: 60_000 }),
  async (c) => {
    const userId = await loadUserIdFromToken(c);
    const body = await parseRequestJson<{ mutation_id?: unknown; display_name?: unknown }>(c);
    const input = validateUpdateOwnProfileInput(body);
    const row = await updateOwnDisplayName({
      db: c.env.DB,
      userId,
      newDisplayName: input.display_name,
    });
    return success(c, {
      user: {
        id: row.id,
        email: row.email,
        display_name: row.display_name,
        photo_url: row.photo_url,
      },
      message: 'Profil berhasil diperbarui.',
    });
  },
);

// ---------------------------------------------------------------------------
// POST /profile/avatar — multipart upload
// ---------------------------------------------------------------------------

profileRoutes.post(
  '/avatar',
  rateLimit({ key: 'profile.avatar_upload', max: 10, windowMs: 60_000 }),
  async (c) => {
    const userId = await loadUserIdFromToken(c);
    const contentType = c.req.header('Content-Type') ?? '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      throw Errors.validation('Content-Type harus multipart/form-data.');
    }
    const form = await c.req.formData();
    const file = form.get('file');
    if (!isBlobLike(file)) {
      throw Errors.validation('Berkas foto tidak ditemukan.');
    }
    const declaredMime =
      hasType(file) && file.type ? file.type : 'application/octet-stream';
    if (typeof file.size === 'number' && file.size > AVATAR_MAX_SIZE_BYTES) {
      throw Errors.validation('Ukuran foto melebihi batas maksimum 2 MB.', {
        max_size_bytes: AVATAR_MAX_SIZE_BYTES,
      });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const row = await uploadAvatar({
      db: c.env.DB,
      env: c.env,
      userId,
      declaredMimeType: declaredMime,
      bytes,
    });
    return success(c, {
      user: {
        id: row.id,
        email: row.email,
        display_name: row.display_name,
        photo_url: row.photo_url,
      },
      message: 'Foto profil berhasil diperbarui.',
    });
  },
);

// ---------------------------------------------------------------------------
// DELETE /profile/avatar — clear photo_url (fallback inisial)
// ---------------------------------------------------------------------------

profileRoutes.delete('/avatar', async (c) => {
  const userId = await loadUserIdFromToken(c);
  const row = await updateOwnPhotoUrl({
    db: c.env.DB,
    userId,
    newPhotoUrl: null,
  });
  return success(c, {
    user: {
      id: row.id,
      email: row.email,
      display_name: row.display_name,
      photo_url: row.photo_url,
    },
    message: 'Foto profil dihapus.',
  });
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
function hasType(value: unknown): value is { type: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}
