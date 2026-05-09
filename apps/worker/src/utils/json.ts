// apps/worker/src/utils/json.ts

import type { Context } from 'hono';
import { Errors } from '../http/errors.js';

export function safeJsonParse<T = unknown>(raw: string | null | undefined): T | null {
  if (raw == null || raw === '') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function parseRequestJson<T = Record<string, unknown>>(
  c: Context,
): Promise<T> {
  const contentType = c.req.header('Content-Type') ?? '';
  if (!contentType.includes('application/json')) {
    // Empty bodies are allowed for endpoints with optional payloads.
    if (c.req.header('Content-Length') === '0' || c.req.header('Content-Length') == null) {
      return {} as T;
    }
    throw Errors.validation('Content-Type harus application/json.');
  }
  try {
    const body = await c.req.json();
    return (body ?? {}) as T;
  } catch {
    throw Errors.validation('Body JSON tidak valid.');
  }
}
