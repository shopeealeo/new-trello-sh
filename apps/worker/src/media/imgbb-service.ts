// apps/worker/src/media/imgbb-service.ts
//
// Upload gambar ke ImgBB via POST multipart/form-data. Tidak pernah
// me-log API key atau body mentah. Pengaturan retry diurus di luar.

import type { Env } from '../env.js';
import {
  MEDIA_FETCH_USER_AGENT,
  MEDIA_PROVIDER_TIMEOUT_MS,
  ProviderUploadError,
  type ProviderUploadResult,
} from './media-types.js';

interface ImgBBApiResponse {
  data?: {
    id?: string;
    title?: string;
    url?: string;
    display_url?: string;
    delete_url?: string;
    image?: { url?: string };
    thumb?: { url?: string };
  };
  success?: boolean;
  status?: number;
  error?: { message?: string; code?: number };
}

export interface ImgBBUploadInput {
  fileBlob: Blob;
  filename: string;
  env: Env;
  uploadUrl: string;
}

export async function uploadToImgBB(
  input: ImgBBUploadInput,
): Promise<ProviderUploadResult> {
  const apiKey = input.env.IMGBB_API_KEY;
  if (!apiKey) {
    throw new ProviderUploadError({
      provider: 'imgbb',
      message: 'IMGBB_API_KEY belum dikonfigurasi.',
      retryable: false,
    });
  }

  const url = new URL(input.uploadUrl);
  url.searchParams.set('key', apiKey);

  const form = new FormData();
  form.append('image', input.fileBlob, input.filename);
  form.append('name', input.filename);

  let response: Response;
  try {
    response = await fetchWithTimeout(url.toString(), {
      method: 'POST',
      headers: { 'User-Agent': MEDIA_FETCH_USER_AGENT },
      body: form,
    });
  } catch (err) {
    throw new ProviderUploadError({
      provider: 'imgbb',
      message:
        err instanceof Error
          ? `network: ${err.message}`
          : 'Tidak dapat menghubungi ImgBB.',
      retryable: true,
    });
  }

  let body: ImgBBApiResponse | null = null;
  try {
    body = (await response.json()) as ImgBBApiResponse;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const retryable = response.status >= 500 || response.status === 429;
    throw new ProviderUploadError({
      provider: 'imgbb',
      message: `ImgBB HTTP ${response.status}`,
      retryable,
      httpStatus: response.status,
    });
  }
  if (!body || body.success === false || !body.data) {
    throw new ProviderUploadError({
      provider: 'imgbb',
      message: body?.error?.message ?? 'Respons ImgBB tidak valid.',
      retryable: true,
    });
  }

  const data = body.data;
  const finalUrl = data.image?.url ?? data.display_url ?? data.url;
  if (!finalUrl || typeof finalUrl !== 'string') {
    throw new ProviderUploadError({
      provider: 'imgbb',
      message: 'ImgBB tidak mengembalikan URL.',
      retryable: true,
    });
  }

  return {
    provider: 'imgbb',
    url: finalUrl,
    thumbnail_url: data.thumb?.url ?? null,
    provider_file_id: data.id ?? null,
    raw: {
      // Simpan hanya field yang aman (tanpa delete_url, tanpa API key).
      id: data.id ?? null,
      title: data.title ?? null,
      display_url: data.display_url ?? null,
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
