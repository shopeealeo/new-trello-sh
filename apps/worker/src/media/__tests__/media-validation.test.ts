// apps/worker/src/media/__tests__/media-validation.test.ts

import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_MAX_SIZE_BYTES,
  sanitizeAttachmentFilename,
  validateAttachmentMimeType,
  validateAttachmentSize,
  validateCreateAttachmentMetadata,
  validateDeleteAttachmentInput,
  validateMediaProcessRequest,
  ValidationError,
} from '@new-trello/shared';
import { looksLikeDeclaredImage } from '../media-validation.js';

const UUID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('validateAttachmentMimeType', () => {
  it('menerima JPEG, PNG, WEBP, GIF', () => {
    expect(validateAttachmentMimeType('image/jpeg')).toBe('image/jpeg');
    expect(validateAttachmentMimeType('image/png')).toBe('image/png');
    expect(validateAttachmentMimeType('image/webp')).toBe('image/webp');
    expect(validateAttachmentMimeType('image/gif')).toBe('image/gif');
  });

  it('menolak SVG secara default', () => {
    expect(() => validateAttachmentMimeType('image/svg+xml')).toThrow(
      ValidationError,
    );
  });

  it('menolak mime tidak dikenal', () => {
    expect(() => validateAttachmentMimeType('application/pdf')).toThrow(
      ValidationError,
    );
    expect(() => validateAttachmentMimeType('')).toThrow(ValidationError);
  });
});

describe('validateAttachmentSize', () => {
  it('menerima ukuran wajar', () => {
    expect(validateAttachmentSize(1024)).toBe(1024);
    expect(validateAttachmentSize(ATTACHMENT_MAX_SIZE_BYTES)).toBe(
      ATTACHMENT_MAX_SIZE_BYTES,
    );
  });
  it('menolak ukuran nol atau negatif', () => {
    expect(() => validateAttachmentSize(0)).toThrow(ValidationError);
    expect(() => validateAttachmentSize(-5)).toThrow(ValidationError);
  });
  it('menolak ukuran melebihi batas', () => {
    expect(() =>
      validateAttachmentSize(ATTACHMENT_MAX_SIZE_BYTES + 1),
    ).toThrow(ValidationError);
  });
});

describe('sanitizeAttachmentFilename', () => {
  it('menghilangkan separator path dan control chars', () => {
    expect(sanitizeAttachmentFilename('../etc/passwd')).toBe('_etc_passwd');
    expect(sanitizeAttachmentFilename('foto\u0000.png')).toBe('foto.png');
  });
  it('menolak string kosong', () => {
    expect(() => sanitizeAttachmentFilename('')).toThrow(ValidationError);
    expect(() => sanitizeAttachmentFilename('   ')).toThrow(ValidationError);
  });
  it('membatasi panjang 200 char', () => {
    const long = 'a'.repeat(500) + '.png';
    const out = sanitizeAttachmentFilename(long);
    expect(out.length).toBeLessThanOrEqual(200);
  });
});

describe('validateCreateAttachmentMetadata', () => {
  it('menerima payload valid', () => {
    const out = validateCreateAttachmentMetadata({
      id: UUID_A,
      mutation_id: UUID_B,
      source: 'file',
      filename: 'foto.png',
      mime_type: 'image/png',
      size_bytes: 2048,
    });
    expect(out.filename).toBe('foto.png');
    expect(out.source).toBe('file');
  });

  it('menolak mutation_id tidak valid', () => {
    expect(() =>
      validateCreateAttachmentMetadata({
        id: UUID_A,
        mutation_id: 'bukan-uuid',
        source: 'file',
        filename: 'foto.png',
        mime_type: 'image/png',
        size_bytes: 10,
      }),
    ).toThrow(ValidationError);
  });

  it('menolak filename berbahaya (.exe)', () => {
    expect(() =>
      validateCreateAttachmentMetadata({
        id: UUID_A,
        mutation_id: UUID_B,
        source: 'file',
        filename: 'virus.exe',
        mime_type: 'image/png',
        size_bytes: 10,
      }),
    ).toThrow(ValidationError);
  });

  it('menolak caption terlalu panjang', () => {
    expect(() =>
      validateCreateAttachmentMetadata({
        id: UUID_A,
        mutation_id: UUID_B,
        source: 'file',
        filename: 'foto.png',
        mime_type: 'image/png',
        size_bytes: 10,
        caption: 'x'.repeat(600),
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateDeleteAttachmentInput', () => {
  it('menerima payload valid', () => {
    expect(
      validateDeleteAttachmentInput({
        mutation_id: UUID_B,
        expected_revision: 3,
      }),
    ).toEqual({
      mutation_id: UUID_B,
      expected_revision: 3,
    });
  });
  it('menolak expected_revision negatif', () => {
    expect(() =>
      validateDeleteAttachmentInput({
        mutation_id: UUID_B,
        expected_revision: -1,
      }),
    ).toThrow(ValidationError);
  });
});

describe('validateMediaProcessRequest', () => {
  it('menerima payload kosong', () => {
    expect(validateMediaProcessRequest({})).toEqual({});
    expect(validateMediaProcessRequest(null)).toEqual({});
    expect(validateMediaProcessRequest(undefined)).toEqual({});
  });
  it('menolak job_type tidak dikenal', () => {
    expect(() =>
      validateMediaProcessRequest({ job_type: 'send_email' }),
    ).toThrow(ValidationError);
  });
  it('menolak max_jobs di luar batas', () => {
    expect(() => validateMediaProcessRequest({ max_jobs: 0 })).toThrow(
      ValidationError,
    );
    expect(() => validateMediaProcessRequest({ max_jobs: 100 })).toThrow(
      ValidationError,
    );
  });
});

describe('looksLikeDeclaredImage', () => {
  it('mendeteksi PNG magic bytes', () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(looksLikeDeclaredImage(png, 'image/png')).toBe(true);
    expect(looksLikeDeclaredImage(png, 'image/jpeg')).toBe(false);
  });
  it('mendeteksi JPEG SOI', () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(looksLikeDeclaredImage(jpg, 'image/jpeg')).toBe(true);
  });
  it('menolak tipe yang tidak match magic bytes', () => {
    const txt = new Uint8Array([0x54, 0x65, 0x73, 0x74, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(looksLikeDeclaredImage(txt, 'image/png')).toBe(false);
  });
});
