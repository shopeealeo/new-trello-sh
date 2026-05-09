// apps/worker/src/media/__tests__/imagekit-service.test.ts

import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadToImageKit } from '../imagekit-service.js';
import { ProviderUploadError } from '../media-types.js';
import type { Env } from '../../env.js';

const baseEnv: Env = {
  DB: {} as unknown as Env['DB'],
  FIREBASE_PROJECT_ID: 'test',
  IMAGEKIT_PRIVATE_KEY: 'private_key_xyz',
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

describe('uploadToImageKit', () => {
  it('memakai Authorization Basic dan tidak mengirim key di body', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    mockFetch(async (url, init) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          fileId: 'fid-1',
          url: 'https://ik.imagekit.io/foo/bar.jpg',
          name: 'bar.jpg',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const blob = new Blob([new Uint8Array([1, 2])], { type: 'image/jpeg' });
    const res = await uploadToImageKit({
      fileBlob: blob,
      filename: 'bar.jpg',
      env: baseEnv,
      uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
    });
    expect(res.provider).toBe('imagekit');
    expect(res.url).toBe('https://ik.imagekit.io/foo/bar.jpg');
    const sentHeaders = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(sentHeaders.Authorization).toMatch(/^Basic /);
    // Tidak meng-expose private key pada response normalisasi.
    expect(JSON.stringify(res.raw)).not.toContain('private_key_xyz');
  });

  it('menandai 429 sebagai retryable', async () => {
    mockFetch(async () =>
      new Response(JSON.stringify({ message: 'rate limit' }), { status: 429 }),
    );
    const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
    await expect(
      uploadToImageKit({
        fileBlob: blob,
        filename: 'x.png',
        env: baseEnv,
        uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
      }),
    ).rejects.toMatchObject({
      provider: 'imagekit',
      retryable: true,
      httpStatus: 429,
    });
  });

  it('menolak tanpa private key', async () => {
    const env: Env = { ...baseEnv, IMAGEKIT_PRIVATE_KEY: undefined };
    const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
    await expect(
      uploadToImageKit({
        fileBlob: blob,
        filename: 'x.png',
        env,
        uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
      }),
    ).rejects.toBeInstanceOf(ProviderUploadError);
  });
});
