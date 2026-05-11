// apps/worker/src/profile/avatar-upload-service.ts
//
// Avatar upload sync: ImgBB primary → ImageKit fallback. Binary numpang lewat
// di memory Worker, tidak menyentuh R2. Setelah sukses, URL canonical
// disimpan ke `users.photo_url` via `updateOwnPhotoUrl`.
//
// Batasan:
//   - Max 2 MB
//   - MIME whitelist: image/jpeg, image/png, image/webp
//   - Magic-byte check (hindari spoofed Content-Type)
//   - Permintaan gagal → user diminta coba lagi (tidak ada retry queue)

import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { uploadToImgBB } from '../media/imgbb-service.js';
import { uploadToImageKit } from '../media/imagekit-service.js';
import { looksLikeDeclaredImage } from '../media/media-validation.js';
import { ProviderUploadError } from '../media/media-types.js';
import { updateOwnPhotoUrl, type UserProfileRow } from './profile-service.js';

export const AVATAR_MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const AVATAR_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

function sanitizeAvatarFilename(userId: string, declaredMime: string): string {
  const ext =
    declaredMime === 'image/jpeg'
      ? 'jpg'
      : declaredMime === 'image/png'
        ? 'png'
        : declaredMime === 'image/webp'
          ? 'webp'
          : 'bin';
  const safeId = userId.replace(/[^A-Za-z0-9-]+/g, '_').slice(0, 64);
  const ts = Date.now();
  return `avatar-${safeId}-${ts}.${ext}`;
}

export interface UploadAvatarParams {
  db: D1Database;
  env: Env;
  userId: string;
  declaredMimeType: string;
  bytes: Uint8Array;
}

export async function uploadAvatar(
  params: UploadAvatarParams,
): Promise<UserProfileRow> {
  const { bytes, declaredMimeType } = params;

  // Validate size
  if (bytes.byteLength === 0) {
    throw Errors.validation('Berkas foto tidak boleh kosong.');
  }
  if (bytes.byteLength > AVATAR_MAX_SIZE_BYTES) {
    throw Errors.validation(
      `Ukuran foto melebihi batas maksimum 2 MB.`,
      { max_size_bytes: AVATAR_MAX_SIZE_BYTES },
    );
  }

  // Validate MIME
  if (!AVATAR_ALLOWED_MIME_TYPES.includes(declaredMimeType as (typeof AVATAR_ALLOWED_MIME_TYPES)[number])) {
    throw Errors.validation('Tipe foto tidak didukung. Gunakan JPG, PNG, atau WebP.');
  }

  // Validate magic bytes (hindari file non-image yang mengaku image)
  if (!looksLikeDeclaredImage(bytes, declaredMimeType)) {
    throw Errors.validation('Berkas tidak terlihat seperti foto yang valid.');
  }

  const filename = sanitizeAvatarFilename(params.userId, declaredMimeType);
  const blob = new Blob([bytes], { type: declaredMimeType });

  // Pipeline: ImgBB primary → ImageKit fallback
  const imgbbUrl = params.env.IMGBB_UPLOAD_URL ?? 'https://api.imgbb.com/1/upload';
  const imagekitUrl =
    params.env.IMAGEKIT_UPLOAD_URL ??
    'https://upload.imagekit.io/api/v1/files/upload';

  let canonicalUrl: string | null = null;
  let primaryError: string | null = null;

  // Try ImgBB first
  try {
    const result = await uploadToImgBB({
      fileBlob: blob,
      filename,
      env: params.env,
      uploadUrl: imgbbUrl,
    });
    canonicalUrl = result.url;
  } catch (err) {
    if (err instanceof ProviderUploadError) {
      primaryError = `${err.provider}: ${err.message}`;
      console.warn('[avatar] ImgBB failed, trying ImageKit:', primaryError);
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
        env: params.env,
        uploadUrl: imagekitUrl,
      });
      canonicalUrl = result.url;
    } catch (err) {
      if (err instanceof ProviderUploadError) {
        const fallbackError = `${err.provider}: ${err.message}`;
        console.error(
          '[avatar] both providers failed. primary=%s fallback=%s',
          primaryError ?? '(skipped)',
          fallbackError,
        );
        throw Errors.badGateway(
          'Layanan unggah foto sedang tidak tersedia. Silakan coba lagi nanti.',
        );
      }
      throw err;
    }
  }

  if (!canonicalUrl) {
    throw Errors.internal('Unggahan foto gagal tanpa pesan kesalahan.');
  }

  // Persist to users.photo_url
  const updated = await updateOwnPhotoUrl({
    db: params.db,
    userId: params.userId,
    newPhotoUrl: canonicalUrl,
  });
  return updated;
}
