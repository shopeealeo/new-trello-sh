// packages/shared/src/validators/attachment.ts
//
// Validator Tahap 14 untuk upload/delete/retry lampiran kartu. Sengaja
// dipisah dari `validators/media.ts` (session/Telegram/label routing) agar
// ringkas. Hand-rolled — konsisten dengan validator Tahap 4 - 13.

import { ATTACHMENT_PROVIDER_EXTENDED } from '../enums.js';
import {
  assertInEnum,
  assertString,
  assertUuid,
  ValidationError,
} from './common.js';

/** Maksimum ukuran berkas default (10 MB). Worker akan memakai
 *  `MEDIA_MAX_FILE_SIZE_BYTES` dari env untuk mengganti jika dikonfigurasi. */
export const ATTACHMENT_MAX_SIZE_BYTES = 10 * 1024 * 1024;

/** Daftar MIME type yang diizinkan untuk MVP. SVG sengaja tidak masuk karena
 *  memerlukan sanitasi XML tambahan. HEIC juga belum didukung. */
export const ATTACHMENT_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;
export type AttachmentAllowedMime = (typeof ATTACHMENT_ALLOWED_MIME_TYPES)[number];

/** Ekstensi berkas yang selalu ditolak meski MIME dilaporkan image/*. */
export const ATTACHMENT_BLOCKED_EXTENSIONS = [
  'exe', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'js', 'jar',
  'app', 'msi', 'dmg', 'iso', 'com', 'scr', 'html', 'htm',
  'php', 'pl', 'py', 'rb',
] as const;

export const ATTACHMENT_SOURCES = ['file', 'camera'] as const;
export type AttachmentSource = (typeof ATTACHMENT_SOURCES)[number];

/** Pipeline per-provider status yang dihadirkan ke klien. */
export const ATTACHMENT_UPLOAD_STATUSES = [
  'pending',
  'available_r2',
  'available_imgbb',
  'available_imagekit',
  'failed_final',
  'deleted',
] as const;
export type AttachmentUploadStatus =
  (typeof ATTACHMENT_UPLOAD_STATUSES)[number];

// ---------------------------------------------------------------------------
// Create attachment metadata (multipart form fields)
// ---------------------------------------------------------------------------

export interface CreateAttachmentMetadataInput {
  id: string;
  mutation_id: string;
  source: AttachmentSource;
  filename: string;
  mime_type: string;
  size_bytes: number;
  caption?: string;
}

export function sanitizeAttachmentFilename(rawValue: unknown): string {
  if (typeof rawValue !== 'string') {
    throw new ValidationError('Nama berkas tidak valid.', 'filename');
  }
  // Strip path separators + control chars + trim whitespace.
  let name = rawValue
    .replace(/[\\/]+/g, '_')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .trim();
  // Remove leading dots (hidden files) and repeated dots.
  name = name.replace(/^\.+/, '').replace(/\.{2,}/g, '.');
  if (name.length === 0) {
    throw new ValidationError('Nama berkas tidak valid.', 'filename');
  }
  if (name.length > 200) {
    name = name.slice(0, 200);
  }
  return name;
}

export function extractFilenameExtension(filename: string): string | null {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return null;
  return filename.slice(idx + 1).toLowerCase();
}

export function isBlockedExtension(ext: string | null): boolean {
  if (!ext) return false;
  return (ATTACHMENT_BLOCKED_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateAttachmentMimeType(
  value: unknown,
  allowed?: readonly string[],
): AttachmentAllowedMime {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ValidationError('Format berkas belum didukung.', 'mime_type');
  }
  const whitelist = allowed ?? ATTACHMENT_ALLOWED_MIME_TYPES;
  if (!whitelist.includes(value)) {
    throw new ValidationError('Format berkas belum didukung.', 'mime_type');
  }
  return value as AttachmentAllowedMime;
}

export function validateAttachmentSize(
  value: unknown,
  maxBytes: number = ATTACHMENT_MAX_SIZE_BYTES,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value <= 0
  ) {
    throw new ValidationError('Ukuran berkas tidak valid.', 'size_bytes');
  }
  if (value > maxBytes) {
    throw new ValidationError('Ukuran berkas terlalu besar.', 'size_bytes');
  }
  return value;
}

export function validateCreateAttachmentMetadata(
  input: unknown,
  opts?: {
    allowedMimeTypes?: readonly string[];
    maxSizeBytes?: number;
  },
): CreateAttachmentMetadataInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data lampiran tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.id, 'id');
  assertUuid(obj.mutation_id, 'mutation_id');
  assertInEnum(obj.source, ATTACHMENT_SOURCES, 'source');
  const filename = sanitizeAttachmentFilename(obj.filename);
  const ext = extractFilenameExtension(filename);
  if (isBlockedExtension(ext)) {
    throw new ValidationError('Format berkas belum didukung.', 'filename');
  }
  const mime = validateAttachmentMimeType(obj.mime_type, opts?.allowedMimeTypes);
  const size = validateAttachmentSize(obj.size_bytes, opts?.maxSizeBytes);

  let caption: string | undefined;
  if (obj.caption !== undefined && obj.caption !== null) {
    assertString(obj.caption, 'caption', { max: 500 });
    caption = (obj.caption as string).trim();
  }

  return {
    id: obj.id as string,
    mutation_id: obj.mutation_id as string,
    source: obj.source as AttachmentSource,
    filename,
    mime_type: mime,
    size_bytes: size,
    ...(caption !== undefined ? { caption } : {}),
  };
}

// ---------------------------------------------------------------------------
// Delete / retry
// ---------------------------------------------------------------------------

export interface DeleteAttachmentInput {
  mutation_id: string;
  expected_revision: number;
}

export function validateDeleteAttachmentInput(
  input: unknown,
): DeleteAttachmentInput {
  if (typeof input !== 'object' || input === null) {
    throw new ValidationError('Data penghapusan lampiran tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  assertUuid(obj.mutation_id, 'mutation_id');
  if (
    typeof obj.expected_revision !== 'number' ||
    !Number.isInteger(obj.expected_revision) ||
    obj.expected_revision < 0
  ) {
    throw new ValidationError(
      'expected_revision harus integer non-negatif.',
      'expected_revision',
    );
  }
  return {
    mutation_id: obj.mutation_id as string,
    expected_revision: obj.expected_revision as number,
  };
}

// ---------------------------------------------------------------------------
// Media processor invocation (internal)
// ---------------------------------------------------------------------------

export interface MediaProcessRequestInput {
  attachment_id?: string | undefined;
  job_type?:
    | 'upload_to_imgbb'
    | 'upload_to_imagekit'
    | 'delete_r2_after_success'
    | undefined;
  max_jobs?: number | undefined;
}

export function validateMediaProcessRequest(
  input: unknown,
): MediaProcessRequestInput {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object') {
    throw new ValidationError('Payload pemrosesan media tidak valid.');
  }
  const obj = input as Record<string, unknown>;
  const out: MediaProcessRequestInput = {};
  if (obj.attachment_id !== undefined && obj.attachment_id !== null) {
    assertUuid(obj.attachment_id, 'attachment_id');
    out.attachment_id = obj.attachment_id as string;
  }
  if (obj.job_type !== undefined && obj.job_type !== null) {
    assertInEnum(
      obj.job_type,
      [
        'upload_to_imgbb',
        'upload_to_imagekit',
        'delete_r2_after_success',
      ] as const,
      'job_type',
    );
    out.job_type = obj.job_type as MediaProcessRequestInput['job_type'];
  }
  if (obj.max_jobs !== undefined && obj.max_jobs !== null) {
    if (
      typeof obj.max_jobs !== 'number' ||
      !Number.isInteger(obj.max_jobs) ||
      obj.max_jobs <= 0 ||
      obj.max_jobs > 50
    ) {
      throw new ValidationError(
        'max_jobs harus integer 1..50.',
        'max_jobs',
      );
    }
    out.max_jobs = obj.max_jobs;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Status mapper — apa yang diekspos ke frontend
// ---------------------------------------------------------------------------

export interface AttachmentStatusSnapshot {
  upload_status: AttachmentUploadStatus;
  canonical_provider: (typeof ATTACHMENT_PROVIDER_EXTENDED)[number] | null;
  canonical_url: string | null;
  r2_status: string | null;
  imgbb_status: string | null;
  imagekit_status: string | null;
}

export function validateAttachmentStatusSnapshot(
  value: unknown,
): AttachmentStatusSnapshot {
  if (typeof value !== 'object' || value === null) {
    throw new ValidationError('Status lampiran tidak valid.');
  }
  const obj = value as Record<string, unknown>;
  assertInEnum(obj.upload_status, ATTACHMENT_UPLOAD_STATUSES, 'upload_status');
  if (
    obj.canonical_provider !== null &&
    obj.canonical_provider !== undefined
  ) {
    assertInEnum(
      obj.canonical_provider,
      ATTACHMENT_PROVIDER_EXTENDED,
      'canonical_provider',
    );
  }
  return {
    upload_status: obj.upload_status as AttachmentUploadStatus,
    canonical_provider:
      (obj.canonical_provider as AttachmentStatusSnapshot['canonical_provider']) ??
      null,
    canonical_url: (obj.canonical_url as string | null) ?? null,
    r2_status: (obj.r2_status as string | null) ?? null,
    imgbb_status: (obj.imgbb_status as string | null) ?? null,
    imagekit_status: (obj.imagekit_status as string | null) ?? null,
  };
}
