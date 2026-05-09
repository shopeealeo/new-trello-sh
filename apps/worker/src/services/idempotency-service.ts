// apps/worker/src/services/idempotency-service.ts
//
// Placeholder helper. Mutation endpoints in later tahap will:
//   1. lookup idempotency_keys by mutation_id.
//   2. if succeeded -> replay cached response.
//   3. if in_flight -> 409 / wait.
//   4. else -> insert in_flight, run mutation, update status+response_json.
// Tahap 5 only needs the function signatures so later code has a seam.

import type { D1Database } from '@cloudflare/workers-types';
import { one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

export interface IdempotencyRecord {
  id: string;
  mutation_id: string;
  actor_id: string | null;
  scope: string;
  status: 'in_flight' | 'succeeded' | 'failed';
  response_json: string | null;
}

export async function findByMutationId(
  db: D1Database,
  mutationId: string,
): Promise<IdempotencyRecord | null> {
  return one<IdempotencyRecord>(
    db
      .prepare(
        `SELECT id, mutation_id, actor_id, scope, status, response_json
         FROM idempotency_keys
         WHERE mutation_id = ?`,
      )
      .bind(mutationId),
  );
}

/** Writes an 'in_flight' marker so concurrent retries can short-circuit. */
export async function beginMutation(
  db: D1Database,
  params: {
    mutationId: string;
    actorId: string | null;
    scope: string;
    requestHash: string;
    ttlMillis: number;
  },
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `INSERT INTO idempotency_keys (
          id, mutation_id, actor_id, scope, request_hash,
          response_json, status, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, NULL, 'in_flight', ?, ?)`,
      )
      .bind(
        createId(),
        params.mutationId,
        params.actorId,
        params.scope,
        params.requestHash,
        now,
        now + params.ttlMillis,
      ),
  );
}
