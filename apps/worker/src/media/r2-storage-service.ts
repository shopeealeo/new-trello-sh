// apps/worker/src/media/r2-storage-service.ts
//
// Wrapper tipis di atas R2 binding. Memastikan object key ter-sanitasi dan
// tidak pernah meng-expose informasi rahasia. Semua akses ke R2 di Worker
// masuk lewat file ini.

import type { R2Bucket, R2Object, R2ObjectBody } from '@cloudflare/workers-types';
import { Errors } from '../http/errors.js';

/** Karakter yang boleh muncul di object key: alfanumerik, dash, underscore,
 *  titik, slash (sebagai separator). Karakter lain di-ganti dengan '_'. */
function sanitizeSegment(segment: string): string {
  return segment
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^[._]+/g, '')
    .replace(/_+$/g, '')
    .slice(0, 120);
}

export function buildAttachmentObjectKey(params: {
  workspaceId: string;
  boardId: string;
  cardId: string;
  attachmentId: string;
  filename: string;
}): string {
  const safeFilename = sanitizeSegment(params.filename);
  const safeWorkspace = sanitizeSegment(params.workspaceId);
  const safeBoard = sanitizeSegment(params.boardId);
  const safeCard = sanitizeSegment(params.cardId);
  const safeAttachment = sanitizeSegment(params.attachmentId);
  if (
    !safeWorkspace ||
    !safeBoard ||
    !safeCard ||
    !safeAttachment ||
    !safeFilename
  ) {
    throw Errors.validation('Nama berkas tidak valid.');
  }
  return `workspaces/${safeWorkspace}/boards/${safeBoard}/cards/${safeCard}/attachments/${safeAttachment}/${safeFilename}`;
}

export interface R2PutInput {
  key: string;
  body: ArrayBuffer | Uint8Array;
  contentType: string;
  metadata?: Record<string, string>;
}

export async function putAttachmentObject(
  bucket: R2Bucket,
  input: R2PutInput,
): Promise<R2Object> {
  try {
    const options: {
      httpMetadata: { contentType: string };
      customMetadata?: Record<string, string>;
    } = {
      httpMetadata: { contentType: input.contentType },
    };
    if (input.metadata !== undefined) {
      options.customMetadata = input.metadata;
    }
    const result = await bucket.put(input.key, input.body, options);
    if (!result) {
      throw new Error('R2 put returned null');
    }
    return result;
  } catch (err) {
    console.error('[r2.put]', err instanceof Error ? err.message : err);
    throw Errors.internal('Gagal menyimpan berkas ke penyimpanan sementara.');
  }
}

export async function getAttachmentObject(
  bucket: R2Bucket,
  key: string,
): Promise<R2ObjectBody | null> {
  try {
    const object = await bucket.get(key);
    return object;
  } catch (err) {
    console.error('[r2.get]', err instanceof Error ? err.message : err);
    throw Errors.internal('Gagal membaca berkas dari penyimpanan sementara.');
  }
}

export async function deleteAttachmentObject(
  bucket: R2Bucket,
  key: string,
): Promise<void> {
  try {
    await bucket.delete(key);
  } catch (err) {
    console.error('[r2.delete]', err instanceof Error ? err.message : err);
    throw Errors.internal('Gagal menghapus berkas dari penyimpanan sementara.');
  }
}
