// apps/worker/src/media/__tests__/imgbb-service.test.ts

import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadToImgBB } from '../imgbb-service.js';
import { ProviderUploadError } from '../media-types.js';
import type { Env } from '../../env.js';

const baseEnv: Env = {
  DB: {} as unknown as Env['DB'],
  FIREBASE_PROJECT_ID: 'test',
  IMGBB_API_KEY: 'key-xyz-123',
};

function mockFetch(impl: (url: string, init: RequestInit) => Promise<Response>): void {
  (globalThis as unknown as { fetch: typeof fetch }).fetch = vi.fn(
    async (input: RequestInfo | URL, init: RequestInit | undefined) => {
      const url = typeof input === 'string' ? input : input.toString();
      return impl(url, init ?? {});
    },
  ) as unknown as typeof fetch;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('uploadToImgBB', () => {
  it('mengembalikan URL kanonikal saat sukses', async () => {
    mockFetch(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: 'abc',
            display_url: 'https://i.ibb.co/xyz.jpg',
            thumb: { url: 'https://i.ibb.co/xyz-thumb.jpg' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], {
      type: 'image/jpeg',
    });
    const res = await uploadToImgBB({
      fileBlob: blob,
      filename: 'foto.jpg',
      env: baseEnv,
      uploadUrl: 'https://api.imgbb.com/1/upload',
    });
    expect(res.provider).toBe('imgbb');
    expect(res.url).toBe('https://i.ibb.co/xyz.jpg');
    expect(res.thumbnail_url).toBe('https://i.ibb.co/xyz-thumb.jpg');
    // Tidak meng-expose API key pada raw.
    expect(JSON.stringify(res.raw)).not.toContain('key-xyz-123');
  });

  it('menandai error 5xx sebagai retryable', async () => {
    mockFetch(async () => new Response('server', { status: 500 }));
    const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
    await expect(
      uploadToImgBB({
        fileBlob: blob,
        filename: 'x.png',
        env: baseEnv,
        uploadUrl: 'https://api.imgbb.com/1/upload',
      }),
    ).rejects.toMatchObject({
      provider: 'imgbb',
      retryable: true,
      httpStatus: 500,
    });
  });

  it('menolak jika API key belum dikonfigurasi', async () => {
    const env: Env = { ...baseEnv, IMGBB_API_KEY: undefined };
    const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
    await expect(
      uploadToImgBB({
        fileBlob: blob,
        filename: 'x.png',
        env,
        uploadUrl: 'https://api.imgbb.com/1/upload',
      }),
    ).rejects.toBeInstanceOf(ProviderUploadError);
  });
});
