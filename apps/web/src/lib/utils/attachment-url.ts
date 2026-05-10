// apps/web/src/lib/utils/attachment-url.ts
//
// Resolve image URL untuk cover/preview. Saat canonical_url (ImgBB/ImageKit)
// belum tersedia, fallback ke Worker proxy '/attachments/:id/file' (R2 stage).

import { buildAbsoluteApiUrl } from '$lib/api/client.js';

export interface AttachmentUrlSource {
  attachment_id: string;
  canonical_url?: string | null;
  thumb_url?: string | null;
}

/**
 * URL untuk outer card cover (kanban view).
 *
 * CATATAN: ImgBB thumbnail_url adalah **square crop 144×144 / 320×240**,
 * bukan proporsional. Kalau dipakai di outer card, image portrait/landscape
 * akan ter-crop jadi square dan merusak visual. Jadi kita **tidak pakai
 * thumb_url** untuk cover outer card — pakai canonical_url (ukuran asli
 * proporsional dari ImgBB). Fallback ke R2 proxy saat belum promoted.
 */
export function resolveThumbUrl(src: AttachmentUrlSource): string {
  if (src.canonical_url) return src.canonical_url;
  return buildAbsoluteApiUrl(`/attachments/${src.attachment_id}/file`);
}

/** URL untuk full resolution (modal sticky cover + lightbox zoom).  */
export function resolveFullUrl(src: AttachmentUrlSource): string {
  if (src.canonical_url) return src.canonical_url;
  return buildAbsoluteApiUrl(`/attachments/${src.attachment_id}/file`);
}
