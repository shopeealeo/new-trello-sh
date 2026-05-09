// apps/worker/src/media/imagekit-service.ts
//
// Upload ke ImageKit.io sebagai provider fallback. Autentikasi memakai HTTP
// Basic dengan private key (Worker Secret). Private key TIDAK pernah
// ditulis ke log atau response.

import type { Env } from '../env.js';
import {
  MEDIA_FETCH_USER_AGENT,
  MEDIA_PROVIDER_TIMEOUT_MS,
  ProviderUploadError,
  type ProviderUploadResult,
} from './media-types.js';

interface ImageKitApiResponse {
  fileId?: string;
  name?: string;
  url?: string;
  thumbnailUrl?: string;
  filePath?: string;
  size?: number;
  fileType?: string;
  message?: string;
  help?: string;
}

export interface ImageKitUploadInput {
  fileBlob: Blob;
  filename: string;
  env: Env;
  uploadUrl: string;
}

function base64Encode(value: string): string {
  // Worker runtime menyediakan btoa global.
  return btoa(value);
}

export async function uploadToImageKit(
  input: ImageKitUploadInput,
): Promise<ProviderUploadResult> {
  const privateKey = input.env.IMAGEKIT_PRIVATE_KEY;
  if (!privateKey) {
    throw new ProviderUploadError({
      provider: 'imagekit',
      message: 'IMAGEKIT_PRIVATE_KEY belum dikonfigurasi.',
      retryable: false,
    });
  }

  const form = new FormData();
  form.append('file', input.fileBlob, input.filename);
  form.append('fileName', input.filename);
  form.append('useUniqueFileName', 'true');

  const authHeader = 'Basic ' + base64Encode(`${privateKey}:`);

  let response: Response;
  try {
    response = await fetchWithTimeout(input.uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'User-Agent': MEDIA_FETCH_USER_AGENT,
      },
      body: form,
    });
  } catch (err) {
    throw new ProviderUploadError({
      provider: 'imagekit',
      message:
        err instanceof Error
          ? `network: ${err.message}`
          : 'Tidak dapat menghubungi ImageKit.',
      retryable: true,
    });
  }

  let body: ImageKitApiResponse | null = null;
  try {
    body = (await response.json()) as ImageKitApiResponse;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const retryable = response.status >= 500 || response.status === 429;
    throw new ProviderUploadError({
      provider: 'imagekit',
      message: `ImageKit HTTP ${response.status}${
        body?.message ? `: ${body.message}` : ''
      }`,
      retryable,
      httpStatus: response.status,
    });
  }
  if (!body || !body.url) {
    throw new ProviderUploadError({
      provider: 'imagekit',
      message: body?.message ?? 'Respons ImageKit tidak valid.',
      retryable: true,
    });
  }

  return {
    provider: 'imagekit',
    url: body.url,
    thumbnail_url: body.thumbnailUrl ?? null,
    provider_file_id: body.fileId ?? null,
    raw: {
      fileId: body.fileId ?? null,
      filePath: body.filePath ?? null,
      name: body.name ?? null,
      fileType: body.fileType ?? null,
    },
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MEDIA_PROVIDER_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
