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

/** URL untuk thumbnail kecil (outer card cover).  */
export function resolveThumbUrl(src: AttachmentUrlSource): string {
  if (src.thumb_url) return src.thumb_url;
  if (src.canonical_url) return src.canonical_url;
  return buildAbsoluteApiUrl(`/attachments/${src.attachment_id}/file`);
}

/** URL untuk full resolution (modal sticky cover + lightbox zoom).  */
export function resolveFullUrl(src: AttachmentUrlSource): string {
  if (src.canonical_url) return src.canonical_url;
  return buildAbsoluteApiUrl(`/attachments/${src.attachment_id}/file`);
}
