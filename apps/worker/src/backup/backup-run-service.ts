// apps/worker/src/backup/backup-run-service.ts
//
// CRUD `backup_runs`, `backup_run_attempts`, `backup_items`, dan menggabungkan
// policy retry 3x/hari × 5 hari dari spesifikasi lifecycle. Tidak pernah
// menulis secret ke kolom mana pun; yang disimpan hanya hash URL GAS.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { all, batch, one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import type { Env } from '../env.js';
import type { BackupRunRow, BackupStatus } from './backup-types.js';
import { computeGasUrlHash } from './backup-gas-client.js';
import { currentBackupMonth } from './backup-month-service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export function resolveBackupPolicy(env: Env): {
  maxAttemptsPerDay: number;
  maxRetryDays: number;
} {
  return {
    maxAttemptsPerDay: parsePositiveInt(env.BACKUP_MAX_ATTEMPTS_PER_DAY, 3),
    maxRetryDays: parsePositiveInt(env.BACKUP_MAX_RETRY_DAYS, 5),
  };
}

export async function findActiveBackupRunForMonth(
  db: D1Database,
  targetMonth: string,
): Promise<BackupRunRow | null> {
  return one<BackupRunRow>(
    db
      .prepare(
        `SELECT * FROM backup_runs
          WHERE target_month = ?
            AND status NOT IN ('failed_final','skipped')
          ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(targetMonth),
  );
}

export async function findLatestBackupRunForMonth(
  db: D1Database,
  targetMonth: string,
): Promise<BackupRunRow | null> {
  return one<BackupRunRow>(
    db
      .prepare(
        `SELECT * FROM backup_runs
          WHERE target_month = ?
          ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(targetMonth),
  );
}

export async function findSuccessfulBackupRunForMonth(
  db: D1Database,
  targetMonth: string,
  options: { requireVerified?: boolean } = {},
): Promise<BackupRunRow | null> {
  const requireVerified = options.requireVerified === true;
  return one<BackupRunRow>(
    db
      .prepare(
        `SELECT * FROM backup_runs
          WHERE target_month = ? AND status = 'success'
            ${requireVerified ? 'AND backup_verified = 1' : ''}
          ORDER BY backup_completed_at DESC LIMIT 1`,
      )
      .bind(targetMonth),
  );
}

export async function createOrGetBackupRun(
  db: D1Database,
  env: Env,
  targetMonth: string,
): Promise<BackupRunRow> {
  const existing = await findActiveBackupRunForMonth(db, targetMonth);
  if (existing) return existing;
  const policy = resolveBackupPolicy(env);
  const gasUrlHash = await computeGasUrlHash(env);
  const id = createId();
  const now = nowMillis();
  await run(
    db
      .prepare(
        `INSERT INTO backup_runs (
           id, backup_month, target_month, status, day_index,
           attempts_today, total_attempts, max_attempts_per_day,
           max_retry_days, gas_webapp_url_hash, google_sheet_id,
           google_sheet_url, rows_exported, bytes_exported,
           backup_started_at, backup_completed_at, backup_verified,
           last_error, created_at, updated_at
         ) VALUES (?, ?, ?, 'pending', 1, 0, 0, ?, ?, ?, NULL, NULL, 0, 0,
                   NULL, NULL, 0, NULL, ?, ?)`,
      )
      .bind(
        id,
        currentBackupMonth(now),
        targetMonth,
        policy.maxAttemptsPerDay,
        policy.maxRetryDays,
        gasUrlHash,
        now,
        now,
      ),
  );
  const row = await findActiveBackupRunForMonth(db, targetMonth);
  if (!row) throw new Error('Gagal membuat backup_runs row.');
  return row;
}

export async function markBackupRunning(
  db: D1Database,
  runId: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE backup_runs
            SET status = 'running', backup_started_at = ?, updated_at = ?
          WHERE id = ?`,
      )
      .bind(now, now, runId),
  );
}

export async function recordBackupAttemptStart(
  db: D1Database,
  run: BackupRunRow,
): Promise<{ attempt_id: string; attempt_number: number }> {
  const attemptNumber = run.total_attempts + 1;
  const id = createId();
  const now = nowMillis();
  await batch(db, [
    db
      .prepare(
        `INSERT INTO backup_run_attempts (
           id, backup_run_id, attempt_number, day_index, status,
           started_at, finished_at, rows_exported, error_message, response_json
         ) VALUES (?, ?, ?, ?, 'running', ?, NULL, 0, NULL, NULL)`,
      )
      .bind(id, run.id, attemptNumber, run.day_index, now),
    db
      .prepare(
        `UPDATE backup_runs
            SET total_attempts = ?, attempts_today = attempts_today + 1, updated_at = ?
          WHERE id = ?`,
      )
      .bind(attemptNumber, now, run.id),
  ]);
  return { attempt_id: id, attempt_number: attemptNumber };
}

export async function markAttemptSuccess(
  db: D1Database,
  attemptId: string,
  params: { rows_exported: number; responseJson: string | null },
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE backup_run_attempts
            SET status = 'success', finished_at = ?, rows_exported = ?, response_json = ?
          WHERE id = ?`,
      )
      .bind(now, params.rows_exported, params.responseJson, attemptId),
  );
}

export async function markAttemptFailure(
  db: D1Database,
  attemptId: string,
  params: { error_message: string; responseJson: string | null },
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE backup_run_attempts
            SET status = 'failed', finished_at = ?, error_message = ?, response_json = ?
          WHERE id = ?`,
      )
      .bind(now, params.error_message.slice(0, 500), params.responseJson, attemptId),
  );
}

export async function markBackupSuccess(
  db: D1Database,
  runRow: BackupRunRow,
  params: {
    rows_exported: number;
    bytes_exported: number;
    google_sheet_id: string | null;
    google_sheet_url: string | null;
    backup_verified?: boolean;
  },
): Promise<void> {
  const now = nowMillis();
  const totalRows = runRow.rows_exported + params.rows_exported;
  const totalBytes = runRow.bytes_exported + params.bytes_exported;
  const verifiedValue = params.backup_verified === false ? 0 : 1;
  await run(
    db
      .prepare(
        `UPDATE backup_runs
            SET status = 'success',
                backup_completed_at = ?,
                rows_exported = ?,
                bytes_exported = ?,
                google_sheet_id = COALESCE(?, google_sheet_id),
                google_sheet_url = COALESCE(?, google_sheet_url),
                backup_verified = ?,
                last_error = NULL,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        now,
        totalRows,
        totalBytes,
        params.google_sheet_id,
        params.google_sheet_url,
        verifiedValue,
        now,
        runRow.id,
      ),
  );
}

export function computeNextBackupOutcome(params: {
  run: BackupRunRow;
  now: number;
}): {
  nextStatus: BackupStatus;
  nextDayIndex: number;
  nextAttemptsToday: number;
} {
  const { run: r, now } = params;
  const attemptsToday = r.attempts_today;
  if (attemptsToday >= r.max_attempts_per_day) {
    const nextDay = r.day_index + 1;
    if (nextDay > r.max_retry_days) {
      return {
        nextStatus: 'failed_final',
        nextDayIndex: r.day_index,
        nextAttemptsToday: attemptsToday,
      };
    }
    return {
      nextStatus: 'failed_for_day',
      nextDayIndex: nextDay,
      nextAttemptsToday: 0,
    };
  }
  return {
    nextStatus: 'pending',
    nextDayIndex: r.day_index,
    nextAttemptsToday: attemptsToday,
  };
  void now;
}

export async function markBackupFailure(
  db: D1Database,
  runRow: BackupRunRow,
  params: { error_message: string },
): Promise<{ nextStatus: BackupStatus }> {
  const outcome = computeNextBackupOutcome({ run: runRow, now: nowMillis() });
  const now = nowMillis();
  await runBackupRunUpdate(db, runRow.id, {
    status: outcome.nextStatus,
    dayIndex: outcome.nextDayIndex,
    attemptsToday: outcome.nextAttemptsToday,
    lastError: params.error_message,
    completedAt: outcome.nextStatus === 'failed_final' ? now : null,
    updatedAt: now,
  });
  return { nextStatus: outcome.nextStatus };
}

async function runBackupRunUpdate(
  db: D1Database,
  id: string,
  patch: {
    status: BackupStatus;
    dayIndex: number;
    attemptsToday: number;
    lastError: string | null;
    completedAt: number | null;
    updatedAt: number;
  },
): Promise<void> {
  await run(
    db
      .prepare(
        `UPDATE backup_runs
            SET status = ?, day_index = ?, attempts_today = ?,
                last_error = ?, backup_completed_at = COALESCE(?, backup_completed_at),
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        patch.status,
        patch.dayIndex,
        patch.attemptsToday,
        patch.lastError ? patch.lastError.slice(0, 500) : null,
        patch.completedAt,
        patch.updatedAt,
        id,
      ),
  );
}

export function buildBackupItemStatements(
  db: D1Database,
  backupRunId: string,
  targetMonth: string,
  tables: Array<{ table_name: string; row_count: number; checksum: string }>,
  status: 'exported' | 'skipped',
): D1PreparedStatement[] {
  const now = nowMillis();
  return tables.map((t) =>
    db
      .prepare(
        `INSERT INTO backup_items (
           id, backup_run_id, table_name, target_month, row_count,
           status, exported_at, checksum, error_message
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .bind(
        createId(),
        backupRunId,
        t.table_name,
        targetMonth,
        t.row_count,
        status,
        now,
        t.checksum,
      ),
  );
}

export async function markRowsAsBackedUp(
  db: D1Database,
  targetMonth: string,
  tableName: 'activity_logs' | 'realtime_outbox' | 'notifications' | 'telegram_notification_logs',
): Promise<void> {
  await run(
    db
      .prepare(
        `UPDATE ${tableName}
            SET backup_status = 'backed_up'
          WHERE retention_month <= ? AND backup_status = 'not_yet'`,
      )
      .bind(targetMonth),
  );
}

export async function getRecentSuccessfulBackupRuns(
  db: D1Database,
  limit: number,
): Promise<BackupRunRow[]> {
  return all<BackupRunRow>(
    db
      .prepare(
        `SELECT * FROM backup_runs
          WHERE status = 'success'
          ORDER BY backup_completed_at DESC
          LIMIT ?`,
      )
      .bind(limit),
  );
}

export { DAY_MS };
