// apps/worker/src/realtime/outbox-publisher.ts
//
// Membaca `realtime_outbox` berstatus `pending` (atau `failed` yang masih
// di bawah REALTIME_MAX_ATTEMPTS), memvalidasi envelope, lalu menulis ke
// Firebase RTDB. Setiap row diupdate sesuai hasil publish:
//   - sukses                         → status='published', published_at=now.
//   - gagal retryable                → status='failed', attempts++, last_error.
//   - gagal permanen (envelope rusak) → status='skipped'.
//
// PUT ke `/events/.../{event_id}.json` membuat operasi idempotent terhadap
// retry karena body identik hanya menimpa key yang sama.

import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../env.js';
import { all, run } from '../db/d1.js';
import { nowMillis } from '../utils/time.js';
import { parseEnvelopeJson, isEnvelopeErrorPermanent } from './event-envelope.js';
import {
  buildRtdbPaths,
  publishEnvelope,
  type RtdbWriteDeps,
} from './firebase-rtdb-client.js';
import type {
  OutboxFetchOptions,
  OutboxRowForPublish,
  PublishSummary,
} from './realtime-types.js';

export const DEFAULT_BATCH_SIZE = 50;
export const DEFAULT_MAX_ATTEMPTS = 5;

function parseInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return n;
}

export function resolvePublisherOptions(env: Env): OutboxFetchOptions {
  return {
    batchSize: parseInt(env.REALTIME_PUBLISH_BATCH_SIZE, DEFAULT_BATCH_SIZE),
    maxAttempts: parseInt(env.REALTIME_MAX_ATTEMPTS, DEFAULT_MAX_ATTEMPTS),
  };
}

async function claimRows(
  db: D1Database,
  batchSize: number,
  maxAttempts: number,
): Promise<OutboxRowForPublish[]> {
  return all<OutboxRowForPublish>(
    db
      .prepare(
        `SELECT id, event_id, mutation_id, workspace_id, board_id,
                entity_type, entity_id, action, event_payload_json,
                status, attempts, created_at
           FROM realtime_outbox
          WHERE (status = 'pending'
                 OR (status = 'failed' AND attempts < ?))
          ORDER BY created_at ASC
          LIMIT ?`,
      )
      .bind(maxAttempts, batchSize),
  );
}

async function markPublished(
  db: D1Database,
  id: string,
  attempts: number,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE realtime_outbox
            SET status = 'published',
                published_at = ?,
                updated_at = ?,
                attempts = ?,
                last_error = NULL
          WHERE id = ?`,
      )
      .bind(now, now, attempts, id),
  );
}

async function markFailed(
  db: D1Database,
  id: string,
  attempts: number,
  maxAttempts: number,
  reason: string,
): Promise<'failed' | 'skipped'> {
  const now = nowMillis();
  const terminal = attempts >= maxAttempts;
  const nextStatus: 'failed' | 'skipped' = terminal ? 'skipped' : 'failed';
  await run(
    db
      .prepare(
        `UPDATE realtime_outbox
            SET status = ?,
                attempts = ?,
                last_error = ?,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(nextStatus, attempts, reason.slice(0, 1024), now, id),
  );
  return nextStatus;
}

async function markSkippedPermanent(
  db: D1Database,
  id: string,
  attempts: number,
  reason: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE realtime_outbox
            SET status = 'skipped',
                attempts = ?,
                last_error = ?,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(attempts, reason.slice(0, 1024), now, id),
  );
}

export interface PublisherDeps extends RtdbWriteDeps {
  /** Injection point untuk unit test: publish satu envelope. */
  publishFn?: (
    env: Env,
    envelope: import('@new-trello/shared').RealtimeEventEnvelope,
    deps: RtdbWriteDeps,
  ) => Promise<{ paths: string[] } | void>;
  /** Override untuk nowMillis saat test. */
  nowFn?: () => number;
}

export interface PublishPendingOptions {
  batchSize?: number;
  maxAttempts?: number;
  deps?: PublisherDeps;
}

export async function publishPendingRealtimeOutbox(
  env: Env,
  options: PublishPendingOptions = {},
): Promise<PublishSummary> {
  const db = env.DB;
  const resolved = resolvePublisherOptions(env);
  const batchSize = options.batchSize ?? resolved.batchSize;
  const maxAttempts = options.maxAttempts ?? resolved.maxAttempts;

  const rows = await claimRows(db, batchSize, maxAttempts);
  const summary: PublishSummary = {
    total: rows.length,
    published: 0,
    failed: 0,
    skipped: 0,
    published_event_ids: [],
  };

  const deps: PublisherDeps = options.deps ?? {};
  const publishFn = deps.publishFn ?? publishEnvelope;

  for (const row of rows) {
    const nextAttempts = row.attempts + 1;
    const parsed = parseEnvelopeJson(row.event_payload_json);
    if (!parsed.ok) {
      const reason = parsed.issues
        .map((i) => `${i.field}: ${i.message}`)
        .join(' | ');
      if (isEnvelopeErrorPermanent(parsed.issues)) {
        await markSkippedPermanent(db, row.id, nextAttempts, reason);
        summary.skipped += 1;
      } else {
        const status = await markFailed(db, row.id, nextAttempts, maxAttempts, reason);
        if (status === 'skipped') summary.skipped += 1;
        else summary.failed += 1;
      }
      continue;
    }

    const envelope = parsed.envelope;
    // Envelope tanpa path RTDB sama sekali dianggap skipped permanen.
    if (buildRtdbPaths(envelope).length === 0) {
      await markSkippedPermanent(
        db,
        row.id,
        nextAttempts,
        'envelope tanpa workspace_id dan board_id',
      );
      summary.skipped += 1;
      continue;
    }

    try {
      await publishFn(env, envelope, deps);
      await markPublished(db, row.id, nextAttempts);
      summary.published += 1;
      summary.published_event_ids?.push(envelope.event_id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = await markFailed(db, row.id, nextAttempts, maxAttempts, message);
      if (status === 'skipped') summary.skipped += 1;
      else summary.failed += 1;
    }
  }

  return summary;
}

export function isPublisherEnabled(env: Env): boolean {
  const value = (env.REALTIME_PUBLISHER_ENABLED ?? 'true').toLowerCase();
  return value !== 'false' && value !== '0' && value !== 'no';
}

/** Helper tipis untuk retry-only sweep (digunakan dari route internal). */
export async function retryFailedRealtimeOutbox(
  env: Env,
  options: PublishPendingOptions = {},
): Promise<PublishSummary> {
  // Implementasi saat ini: publishPendingRealtimeOutbox sudah mencakup retry
  // untuk row dengan status='failed' dan attempts<maxAttempts. Kita expose
  // sebagai alias agar route/tests lebih deklaratif.
  return publishPendingRealtimeOutbox(env, options);
}
