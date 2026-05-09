// apps/worker/src/http/response.ts
//
// Uniform API response envelope: { ok, data } or { ok:false, error }.
// See .kiro/steering/coding-conventions.md for the contract.

import type { Context } from 'hono';
import { ApiError } from './errors.js';

export interface SuccessBody<T> {
  ok: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ErrorBody {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function success<T>(
  c: Context,
  data: T,
  status: 200 | 201 | 204 = 200,
  meta?: Record<string, unknown>,
): Response {
  const body: SuccessBody<T> = meta ? { ok: true, data, meta } : { ok: true, data };
  return c.json(body, status);
}

export function failure(
  c: Context,
  error: ApiError,
): Response {
  const body: ErrorBody = {
    ok: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    },
  };
  // Cloudflare Workers types accept numeric status; cast for Hono.
  return c.json(body, error.status as 400 | 401 | 403 | 404 | 409 | 500);
}

/** Serialize any caught exception into a standard error body. */
export function failureFromUnknown(c: Context, err: unknown): Response {
  if (err instanceof ApiError) {
    return failure(c, err);
  }
  // Do not leak raw error details in production; keep a stable 500 shape.
  const message = err instanceof Error ? err.message : 'unknown error';
  console.error('[unhandled]', message);
  const fallback = new ApiError(500, 'INTERNAL_ERROR', 'Terjadi kesalahan internal.');
  return failure(c, fallback);
}
