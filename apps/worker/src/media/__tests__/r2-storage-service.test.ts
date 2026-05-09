// apps/worker/src/media/__tests__/r2-storage-service.test.ts

import { describe, expect, it } from 'vitest';
import { buildAttachmentObjectKey } from '../r2-storage-service.js';

describe('buildAttachmentObjectKey', () => {
  const baseIds = {
    workspaceId: 'ws-1',
    boardId: 'brd-1',
    cardId: 'crd-1',
    attachmentId: 'att-1',
  };

  it('menghasilkan prefix workspaces/boards/cards/attachments', () => {
    const key = buildAttachmentObjectKey({
      ...baseIds,
      filename: 'foto.png',
    });
    expect(key).toBe(
      'workspaces/ws-1/boards/brd-1/cards/crd-1/attachments/att-1/foto.png',
    );
  });

  it('mengganti karakter berbahaya', () => {
    const key = buildAttachmentObjectKey({
      ...baseIds,
      filename: '../../passwd secret.png',
    });
    expect(key).not.toContain('..');
    expect(key).not.toContain(' ');
    expect(key.endsWith('/passwd_secret.png')).toBe(true);
  });

  it('menolak filename yang setelah sanitasi kosong', () => {
    expect(() =>
      buildAttachmentObjectKey({ ...baseIds, filename: '///' }),
    ).toThrow();
  });
});
