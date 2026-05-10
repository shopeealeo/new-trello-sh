// apps/worker/src/purge/purge-run-service.ts

import type { D1Database } from '@cloudflare/workers-types';
import { batch, one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import type { Env } from '../env.js';
import type { PurgeRunRow, PurgeStatus } from './purge-types.js';

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export function resolvePurgePolicy(env: Env): {
  maxAttemptsPerDay: number;
  maxRetryDays: number;
} {
  return {
    maxAttemptsPerDay: parsePositiveInt(env.PURGE_MAX_ATTEMPTS_PER_DAY, 3),
    maxRetryDays: parsePositiveInt(env.PURGE_MAX_RETRY_DAYS, 5),
  };
}

export async function findActivePurgeRunForMonth(
  db: D1Database,
  targetMonth: string,
): Promise<PurgeRunRow | null> {
  return one<PurgeRunRow>(
    db
      .prepare(
        `SELECT * FROM purge_runs
          WHERE target_month = ?
            AND status NOT IN ('failed_final','skipped')
          ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(targetMonth),
  );
}

export async function createOrGetPurgeRun(
  db: D1Database,
  env: Env,
  targetMonth: string,
  backupRunId: string | null,
): Promise<PurgeRunRow> {
  const existing = await findActivePurgeRunForMonth(db, targetMonth);
  if (existing) return existing;
  const policy = resolvePurgePolicy(env);
  const id = createId();
  const now = nowMillis();
  await run(
    db
      .prepare(
        `INSERT INTO purge_runs (
           id, target_month, status, backup_run_id, day_index,
           attempts_today, total_attempts, max_attempts_per_day,
           max_retry_days, rows_deleted, purge_started_at, purge_completed_at,
           last_error, created_at, updated_at
         ) VALUES (?, ?, 'pending', ?, 1, 0, 0, ?, ?, 0, NULL, NULL, NULL, ?, ?)`,
      )
      .bind(
        id,
        targetMonth,
        backupRunId,
        policy.maxAttemptsPerDay,
        policy.maxRetryDays,
        now,
        now,
      ),
  );
  const row = await findActivePurgeRunForMonth(db, targetMonth);
  if (!row) throw new Error('Gagal membuat purge_runs row.');
  return row;
}

export async function markPurgeBlocked(
  db: D1Database,
  runId: string,
  reason: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE purge_runs
            SET status = 'blocked_by_backup_failure',
                last_error = ?, updated_at = ?
          WHERE id = ?`,
      )
      .bind(reason.slice(0, 500), now, runId),
  );
}

export async function markPurgeRunning(
  db: D1Database,
  runRow: PurgeRunRow,
): Promise<void> {
  const attemptId = createId();
  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `UPDATE purge_runs
            SET status = 'running',
                total_attempts = total_attempts + 1,
                attempts_today = attempts_today + 1,
                purge_started_at = COALESCE(purge_started_at, ?),
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(now, now, runRow.id),
    db
      .prepare(
        `INSERT INTO purge_run_attempts (
           id, purge_run_id, attempt_number, day_index, status,
           started_at, finished_at, rows_deleted, error_message, response_json
         ) VALUES (?, ?, ?, ?, 'running', ?, NULL, 0, NULL, NULL)`,
      )
      .bind(
        attemptId,
        runRow.id,
        runRow.total_attempts + 1,
        runRow.day_index,
        now,
      ),
  ]);
}

export async function markPurgeAttemptSuccess(
  db: D1Database,
  runRow: PurgeRunRow,
  params: { rows_deleted: number; responseJson: string },
): Promise<void> {
  const now = nowMillis();
  const latest = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM purge_run_attempts
          WHERE purge_run_id = ?
          ORDER BY started_at DESC LIMIT 1`,
      )
      .bind(runRow.id),
  );
  await batch(db, [
    db
      .prepare(
        `UPDATE purge_runs
            SET status = 'success',
                rows_deleted = rows_deleted + ?,
                purge_completed_at = ?,
                last_error = NULL,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(params.rows_deleted, now, now, runRow.id),
    ...(latest
      ? [
          db
            .prepare(
              `UPDATE purge_run_attempts
                  SET status = 'success',
                      finished_at = ?,
                      rows_deleted = ?,
                      response_json = ?
                WHERE id = ?`,
            )
            .bind(now, params.rows_deleted, params.responseJson, latest.id),
        ]
      : []),
  ]);
}

export async function markPurgeAttemptFailure(
  db: D1Database,
  runRow: PurgeRunRow,
  params: { error_message: string; responseJson: string | null },
): Promise<{ nextStatus: PurgeStatus }> {
  const now = nowMillis();
  const attemptsToday = runRow.attempts_today;
  let nextStatus: PurgeStatus;
  let nextDay = runRow.day_index;
  let nextAttemptsToday = attemptsToday;
  if (attemptsToday >= runRow.max_attempts_per_day) {
    nextDay = runRow.day_index + 1;
    if (nextDay > runRow.max_retry_days) {
      nextStatus = 'failed_final';
      nextDay = runRow.day_index;
    } else {
      nextStatus = 'failed_for_day';
      nextAttemptsToday = 0;
    }
  } else {
    nextStatus = 'pending';
  }
  const latest = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM purge_run_attempts
          WHERE purge_run_id = ?
          ORDER BY started_at DESC LIMIT 1`,
      )
      .bind(runRow.id),
  );
  await batch(db, [
    db
      .prepare(
        `UPDATE purge_runs
            SET status = ?, day_index = ?, attempts_today = ?,
                last_error = ?,
                purge_completed_at = CASE WHEN ? = 'failed_final' THEN ? ELSE purge_completed_at END,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        nextStatus,
        nextDay,
        nextAttemptsToday,
        params.error_message.slice(0, 500),
        nextStatus,
        now,
        now,
        runRow.id,
      ),
    ...(latest
      ? [
          db
            .prepare(
              `UPDATE purge_run_attempts
                  SET status = 'failed',
                      finished_at = ?,
                      error_message = ?,
                      response_json = ?
                WHERE id = ?`,
            )
            .bind(
              now,
              params.error_message.slice(0, 500),
              params.responseJson,
              latest.id,
            ),
        ]
      : []),
  ]);
  return { nextStatus };
}
