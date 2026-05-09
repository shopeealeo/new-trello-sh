// apps/worker/src/media/__tests__/attachment-service.test.ts

import { describe, expect, it } from 'vitest';
import {
  deepLinkForAttachment,
  toAttachmentView,
} from '../attachment-service.js';
import type { AttachmentRow } from '../media-types.js';

function baseRow(overrides: Partial<AttachmentRow> = {}): AttachmentRow {
  return {
    id: 'att-1',
    workspace_id: 'ws-1',
    board_id: 'brd-1',
    card_id: 'crd-1',
    list_id: null,
    provider: 'imgbb',
    provider_file_id: null,
    original_filename: 'foto.png',
    mime_type: 'image/png',
    size_bytes: 1024,
    url: '',
    thumbnail_url: null,
    visibility_scope: 'board_members',
    uploaded_by: 'usr-1',
    created_at: 1_700_000_000_000,
    deleted_at: null,
    deleted_by: null,
    server_revision: 1,
    canonical_provider: 'r2',
    canonical_url: null,
    source_provider: 'r2',
    source_url: null,
    r2_object_key: 'workspaces/ws-1/boards/brd-1/cards/crd-1/attachments/att-1/foto.png',
    r2_status: 'stored',
    imgbb_status: 'pending',
    imagekit_status: 'pending',
    upload_status: 'available_r2',
    retry_count: 0,
    retry_day_index: 0,
    next_retry_at: null,
    last_error: null,
    ...overrides,
  };
}

describe('toAttachmentView', () => {
  it('mengekspos preview_url dan tidak membocorkan URL publik saat R2', () => {
    const view = toAttachmentView(baseRow());
    expect(view.upload_status).toBe('available_r2');
    expect(view.canonical_url).toBeNull();
    expect(view.preview_url).toBe('/attachments/att-1/file');
  });

  it('mengubah ke canonical URL saat provider = imgbb', () => {
    const view = toAttachmentView(
      baseRow({
        canonical_provider: 'imgbb',
        canonical_url: 'https://i.ibb.co/zzz.png',
        upload_status: 'available_imgbb',
      }),
    );
    expect(view.canonical_provider).toBe('imgbb');
    expect(view.canonical_url).toBe('https://i.ibb.co/zzz.png');
    expect(view.upload_status).toBe('available_imgbb');
  });

  it('menormalkan upload_status yang tidak dikenal ke pending', () => {
    const view = toAttachmentView(
      baseRow({ upload_status: 'unexpected_value' as unknown as string }),
    );
    expect(view.upload_status).toBe('pending');
  });
});

describe('deepLinkForAttachment', () => {
  it('selalu menghasilkan path relatif /app/...', () => {
    const link = deepLinkForAttachment({
      workspace_id: 'ws-1',
      board_id: 'brd-1',
      card_id: 'crd-1',
    });
    expect(link.startsWith('/app/')).toBe(true);
    expect(link).toContain('card=crd-1');
  });
});
