// apps/worker/src/workspaces/workspace-idempotency.ts
//
// Minimal idempotency helper for mutation endpoints. Keeps one row in
// `idempotency_keys` per `(mutation_id)` unique. Callers should:
//   1. hash the request body with `sha256Hex(JSON.stringify(payload))`.
//   2. call `beginIdempotentMutation()` to register and capture prior state.
//   3. on success, call `completeIdempotentMutation()` to cache the response.
//
// Two outcomes at begin time:
//   * replay   - previous success response is returned; skip the mutation.
//   * proceed  - no prior row, we inserted an in_flight marker. Safe to run.
//   * conflict - prior row exists but request_hash differs -> 409.

import type { D1Database } from '@cloudflare/workers-types';
import { Errors } from '../http/errors.js';
import { one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { sha256Hex } from '../utils/crypto.js';

const DEFAULT_TTL_MILLIS = 24 * 60 * 60 * 1000;

export type IdempotencyBeginResult<T> =
  | { kind: 'proceed'; id: string }
  | { kind: 'replay'; response: T };

interface IdempotencyRow {
  id: string;
  mutation_id: string;
  scope: string;
  request_hash: string;
  status: 'in_flight' | 'succeeded' | 'failed';
  response_json: string | null;
}

export async function hashRequestPayload(payload: unknown): Promise<string> {
  return sha256Hex(JSON.stringify(payload ?? null));
}

export async function beginIdempotentMutation<T>(params: {
  db: D1Database;
  mutationId: string;
  actorId: string | null;
  scope: string;
  requestHash: string;
  ttlMillis?: number;
}): Promise<IdempotencyBeginResult<T>> {
  const existing = await one<IdempotencyRow>(
    params.db
      .prepare(
        `SELECT id, mutation_id, scope, request_hash, status, response_json
           FROM idempotency_keys WHERE mutation_id = ?`,
      )
      .bind(params.mutationId),
  );

  if (existing) {
    if (existing.request_hash !== params.requestHash) {
      throw Errors.conflict(
        'Permintaan ini sudah pernah digunakan dengan isi berbeda.',
      );
    }
    if (existing.status === 'succeeded' && existing.response_json) {
      try {
        const cached = JSON.parse(existing.response_json) as T;
        return { kind: 'replay', response: cached };
      } catch {
        // Fall through to proceed — cache unreadable.
      }
    }
    // In-flight or failed -> let caller retry the mutation.
    return { kind: 'proceed', id: existing.id };
  }

  const id = createId();
  const now = nowMillis();
  await run(
    params.db
      .prepare(
        `INSERT INTO idempotency_keys (
           id, mutation_id, actor_id, scope, request_hash,
           response_json, status, created_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, NULL, 'in_flight', ?, ?)`,
      )
      .bind(
        id,
        params.mutationId,
        params.actorId,
        params.scope,
        params.requestHash,
        now,
        now + (params.ttlMillis ?? DEFAULT_TTL_MILLIS),
      ),
  );
  return { kind: 'proceed', id };
}

export async function completeIdempotentMutation(
  db: D1Database,
  mutationId: string,
  response: unknown,
): Promise<void> {
  await run(
    db
      .prepare(
        `UPDATE idempotency_keys
            SET status = 'succeeded', response_json = ?
          WHERE mutation_id = ?`,
      )
      .bind(JSON.stringify(response ?? null), mutationId),
  );
}

export async function failIdempotentMutation(
  db: D1Database,
  mutationId: string,
): Promise<void> {
  await run(
    db
      .prepare(
        `UPDATE idempotency_keys
            SET status = 'failed'
          WHERE mutation_id = ?`,
      )
      .bind(mutationId),
  );
}
