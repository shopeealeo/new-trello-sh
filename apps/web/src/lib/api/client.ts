// apps/web/src/lib/api/client.ts
//
// Fetch wrapper untuk memanggil Cloudflare Worker. Auto-attach Bearer ID token,
// parse `{ok, data}` / `{ok:false, error}`, map error ke ApiClientError, dan
// redirect saat 401 (sesi berakhir) atau 403 NOT_INVITED.

import { goto } from '$app/navigation';
import { browser } from '$app/environment';
import { getApiBaseUrl } from '../config/env.js';
import { getFreshIdToken } from '../firebase/auth.js';
import {
  ApiClientError,
  createDecodeError,
  createNetworkError,
} from './errors.js';
import type { ApiCallOptions, ApiEnvelope } from './types.js';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/**
 * Generate mutation_id baru (UUID v4). Dipakai oleh helper frontend sebelum
 * mengirim POST/PATCH/DELETE supaya Worker bisa idempotent-retry.
 */
export function createMutationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  // Fallback sederhana (RFC4122 v4-like). Hanya dipakai jika crypto absent.
  const rnd = new Uint8Array(16);
  for (let i = 0; i < rnd.length; i += 1) rnd[i] = Math.floor(Math.random() * 256);
  rnd[6] = (rnd[6] & 0x0f) | 0x40;
  rnd[8] = (rnd[8] & 0x3f) | 0x80;
  const hex = Array.from(rnd, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(
    16,
    20,
  )}-${hex.slice(20)}`;
}

function buildUrl(
  path: string,
  query?: ApiCallOptions['query'],
): string {
  const base = getApiBaseUrl().replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${base}${normalizedPath}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue;
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

async function parseEnvelope<T>(res: Response): Promise<ApiEnvelope<T>> {
  // 204 No Content: fabricate success with undefined data cast to T.
  if (res.status === 204) {
    return { ok: true, data: undefined as T };
  }
  const text = await res.text();
  if (!text) {
    // Kosong tapi status ok → fabricate success envelope.
    if (res.ok) return { ok: true, data: undefined as T };
    throw createDecodeError();
  }
  try {
    return JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    throw createDecodeError();
  }
}

async function handleFailureSideEffects(err: ApiClientError): Promise<void> {
  if (!browser) return;
  // 401 → arahkan ke /login dengan state "sesi berakhir".
  if (err.isSessionInvalid) {
    // Hindari loop jika sudah di /login.
    const here = window.location.pathname;
    if (here !== '/login' && here !== '/not-invited') {
      await goto(`/login?reason=session_expired`, { replaceState: true });
    }
    return;
  }
  if (err.isNotInvited) {
    const here = window.location.pathname;
    if (here !== '/not-invited') {
      await goto('/not-invited', { replaceState: true });
    }
  }
}

async function coreFetch<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  options: ApiCallOptions = {},
): Promise<T> {
  const authenticated = options.authenticated !== false;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };

  let requestBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  if (authenticated) {
    try {
      const token = await getFreshIdToken();
      if (!token) {
        const err = new ApiClientError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
        });
        await handleFailureSideEffects(err);
        throw err;
      }
      headers.Authorization = `Bearer ${token}`;
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw createNetworkError(err);
    }
  }

  let res: Response;
  try {
    const fetchInit: RequestInit = {
      method,
      headers,
    };
    if (requestBody !== undefined) {
      fetchInit.body = requestBody;
    }
    if (options.signal) {
      fetchInit.signal = options.signal;
    }
    res = await fetch(buildUrl(path, options.query), fetchInit);
  } catch (err) {
    throw createNetworkError(err);
  }

  const envelope = await parseEnvelope<T>(res);

  if ('ok' in envelope && envelope.ok === true) {
    return envelope.data;
  }

  const apiError = new ApiClientError({
    status: res.status,
    code:
      'error' in envelope && envelope.error?.code
        ? envelope.error.code
        : 'INTERNAL_ERROR',
    message:
      'error' in envelope && envelope.error?.message
        ? envelope.error.message
        : `HTTP ${res.status}`,
    details:
      'error' in envelope && envelope.error?.details !== undefined
        ? envelope.error.details
        : undefined,
  });
  await handleFailureSideEffects(apiError);
  throw apiError;
}

export function apiGet<T>(path: string, options?: ApiCallOptions): Promise<T> {
  return coreFetch<T>('GET', path, undefined, options);
}

export function apiPost<T>(
  path: string,
  body: unknown,
  options?: ApiCallOptions,
): Promise<T> {
  return coreFetch<T>('POST', path, body, options);
}

export function apiPatch<T>(
  path: string,
  body: unknown,
  options?: ApiCallOptions,
): Promise<T> {
  return coreFetch<T>('PATCH', path, body, options);
}

export function apiPut<T>(
  path: string,
  body: unknown,
  options?: ApiCallOptions,
): Promise<T> {
  return coreFetch<T>('PUT', path, body, options);
}

export function apiDelete<T>(
  path: string,
  body?: unknown,
  options?: ApiCallOptions,
): Promise<T> {
  return coreFetch<T>('DELETE', path, body ?? null, options);
}

// ---------------------------------------------------------------------------
// Multipart upload helper — jangan set Content-Type manual, biarkan browser
// memproduksi boundary. Dipakai oleh media-api.
// ---------------------------------------------------------------------------

export async function apiUpload<T>(
  path: string,
  form: FormData,
  options: ApiCallOptions = {},
): Promise<T> {
  const authenticated = options.authenticated !== false;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };
  // Pastikan caller tidak menyisipkan Content-Type manual yang bisa merusak
  // boundary multipart.
  delete headers['Content-Type'];
  delete headers['content-type'];

  if (authenticated) {
    try {
      const token = await getFreshIdToken();
      if (!token) {
        const err = new ApiClientError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
        });
        await handleFailureSideEffects(err);
        throw err;
      }
      headers.Authorization = `Bearer ${token}`;
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw createNetworkError(err);
    }
  }

  let res: Response;
  try {
    const fetchInit: RequestInit = {
      method: 'POST',
      headers,
      body: form,
    };
    if (options.signal) fetchInit.signal = options.signal;
    res = await fetch(buildUrl(path, options.query), fetchInit);
  } catch (err) {
    throw createNetworkError(err);
  }

  const envelope = await parseEnvelope<T>(res);
  if ('ok' in envelope && envelope.ok === true) {
    return envelope.data;
  }
  const apiError = new ApiClientError({
    status: res.status,
    code:
      'error' in envelope && envelope.error?.code
        ? envelope.error.code
        : 'INTERNAL_ERROR',
    message:
      'error' in envelope && envelope.error?.message
        ? envelope.error.message
        : `HTTP ${res.status}`,
    details:
      'error' in envelope && envelope.error?.details !== undefined
        ? envelope.error.details
        : undefined,
  });
  await handleFailureSideEffects(apiError);
  throw apiError;
}

// ---------------------------------------------------------------------------
// URL helpers
// ---------------------------------------------------------------------------

/** Dapatkan URL absolut (dengan base API) untuk resource tertentu. */
export function buildAbsoluteApiUrl(path: string): string {
  return buildUrl(path);
}
