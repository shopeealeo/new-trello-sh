// apps/worker/src/media/media-validation.ts
//
// Gerbang validasi upload di sisi Worker (final gate). Mengembalikan nilai
// yang sudah ter-normalisasi; kalau gagal, throw ApiError dengan pesan
// Bahasa Indonesia.

import {
  ATTACHMENT_ALLOWED_MIME_TYPES,
  ATTACHMENT_MAX_SIZE_BYTES,
  extractFilenameExtension,
  isBlockedExtension,
  sanitizeAttachmentFilename,
  validateAttachmentMimeType,
  validateAttachmentSize,
  ValidationError,
} from '@new-trello/shared';
import { Errors } from '../http/errors.js';
import type { Env } from '../env.js';

export interface MediaConfig {
  maxSizeBytes: number;
  allowedMimeTypes: readonly string[];
  maxAttemptsPerDay: number;
  maxRetryDays: number;
  deleteR2AfterHours: number;
  processorSecret: string | null;
  primaryProvider: 'imgbb' | 'imagekit';
  fallbackProvider: 'imgbb' | 'imagekit';
  imgbbUploadUrl: string;
  imagekitUploadUrl: string;
  r2DeleteDelayHours: number;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseProvider(
  value: string | undefined,
  fallback: 'imgbb' | 'imagekit',
): 'imgbb' | 'imagekit' {
  if (value === 'imgbb' || value === 'imagekit') return value;
  return fallback;
}

export function loadMediaConfig(env: Env): MediaConfig {
  const allowedRaw = env.MEDIA_ALLOWED_MIME_TYPES ?? '';
  const allowedMimeTypes = allowedRaw
    .split(',')
    .map((s) => s.trim())
    .filter(
      (s): s is string =>
        s.length > 0 &&
        (ATTACHMENT_ALLOWED_MIME_TYPES as readonly string[]).includes(s),
    );
  const resolvedAllowed =
    allowedMimeTypes.length > 0
      ? allowedMimeTypes
      : (ATTACHMENT_ALLOWED_MIME_TYPES as readonly string[]);

  return {
    maxSizeBytes: parsePositiveInt(
      env.MEDIA_MAX_FILE_SIZE_BYTES,
      ATTACHMENT_MAX_SIZE_BYTES,
    ),
    allowedMimeTypes: resolvedAllowed,
    maxAttemptsPerDay: parsePositiveInt(
      env.MEDIA_UPLOAD_MAX_ATTEMPTS_PER_DAY,
      3,
    ),
    maxRetryDays: parsePositiveInt(env.MEDIA_UPLOAD_MAX_RETRY_DAYS, 7),
    deleteR2AfterHours: parsePositiveInt(
      env.R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS,
      24,
    ),
    processorSecret: env.MEDIA_PROCESSOR_SECRET ?? null,
    primaryProvider: parseProvider(env.MEDIA_PROVIDER_PRIMARY, 'imgbb'),
    fallbackProvider: parseProvider(env.MEDIA_PROVIDER_FALLBACK, 'imagekit'),
    imgbbUploadUrl: env.IMGBB_UPLOAD_URL ?? 'https://api.imgbb.com/1/upload',
    imagekitUploadUrl:
      env.IMAGEKIT_UPLOAD_URL ??
      'https://upload.imagekit.io/api/v1/files/upload',
    r2DeleteDelayHours: parsePositiveInt(
      env.R2_DELETE_AFTER_IMGBB_SUCCESS_DELAY_HOURS,
      24,
    ),
  };
}

export interface NormalizedUploadInputs {
  id: string;
  mutation_id: string;
  source: 'file' | 'camera';
  filename: string;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
}

export function normalizeMultipartInputs(params: {
  id: string;
  mutation_id: string;
  source: string | null;
  filename: string | null;
  declaredMimeType: string | null;
  declaredSize: number;
  caption: string | null;
  config: MediaConfig;
}): NormalizedUploadInputs {
  const { config } = params;
  try {
    const source = params.source === 'camera' ? 'camera' : 'file';
    const filename = sanitizeAttachmentFilename(params.filename ?? 'berkas');
    const ext = extractFilenameExtension(filename);
    if (isBlockedExtension(ext)) {
      throw new ValidationError('Format berkas belum didukung.', 'filename');
    }
    const mime = validateAttachmentMimeType(
      params.declaredMimeType,
      config.allowedMimeTypes,
    );
    const size = validateAttachmentSize(params.declaredSize, config.maxSizeBytes);
    const caption =
      params.caption && params.caption.trim().length > 0
        ? params.caption.trim().slice(0, 500)
        : null;
    return {
      id: params.id,
      mutation_id: params.mutation_id,
      source,
      filename,
      mime_type: mime,
      size_bytes: size,
      caption,
    };
  } catch (err) {
    if (err instanceof ValidationError) {
      throw Errors.validation(err.message, err.field ? { field: err.field } : undefined);
    }
    throw err;
  }
}

/** Cek magic bytes sederhana untuk memastikan file yang diklaim image/* memang
 *  image. Hanya signature umum yang dicek. Tidak mengakses network. */
export function looksLikeDeclaredImage(
  bytes: Uint8Array,
  declaredMime: string,
): boolean {
  if (bytes.length < 4) return false;
  const slice = bytes.subarray(0, 12);
  // JPEG: FF D8 FF
  if (
    declaredMime === 'image/jpeg' &&
    slice[0] === 0xff &&
    slice[1] === 0xd8 &&
    slice[2] === 0xff
  ) {
    return true;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    declaredMime === 'image/png' &&
    slice[0] === 0x89 &&
    slice[1] === 0x50 &&
    slice[2] === 0x4e &&
    slice[3] === 0x47 &&
    slice[4] === 0x0d &&
    slice[5] === 0x0a &&
    slice[6] === 0x1a &&
    slice[7] === 0x0a
  ) {
    return true;
  }
  // GIF: 'GIF87a' atau 'GIF89a'
  if (
    declaredMime === 'image/gif' &&
    slice[0] === 0x47 &&
    slice[1] === 0x49 &&
    slice[2] === 0x46 &&
    slice[3] === 0x38 &&
    (slice[4] === 0x37 || slice[4] === 0x39) &&
    slice[5] === 0x61
  ) {
    return true;
  }
  // WEBP: 'RIFF' ... 'WEBP'
  if (
    declaredMime === 'image/webp' &&
    slice[0] === 0x52 &&
    slice[1] === 0x49 &&
    slice[2] === 0x46 &&
    slice[3] === 0x46 &&
    slice[8] === 0x57 &&
    slice[9] === 0x45 &&
    slice[10] === 0x42 &&
    slice[11] === 0x50
  ) {
    return true;
  }
  return false;
}
