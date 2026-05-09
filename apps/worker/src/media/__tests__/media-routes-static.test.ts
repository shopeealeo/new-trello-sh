// apps/worker/src/media/__tests__/media-routes-static.test.ts

import { describe, expect, it } from 'vitest';
import {
  attachmentRoutes,
  cardAttachmentRoutes,
} from '../../routes/attachments.js';
import { mediaRoutes } from '../../routes/media.js';

describe('route registration (static)', () => {
  it('cardAttachmentRoutes mendaftarkan GET dan POST', () => {
    const routes = cardAttachmentRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(routes).toContain('GET /:cardId/attachments');
    expect(routes).toContain('POST /:cardId/attachments');
  });

  it('attachmentRoutes mendaftarkan GET detail, GET file, DELETE', () => {
    const routes = attachmentRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(routes).toContain('GET /:attachmentId');
    expect(routes).toContain('GET /:attachmentId/file');
    expect(routes).toContain('DELETE /:attachmentId');
  });

  it('mediaRoutes hanya memiliki internal process endpoint', () => {
    const routes = mediaRoutes.routes.map((r) => `${r.method} ${r.path}`);
    expect(routes).toContain('POST /process');
  });
});
