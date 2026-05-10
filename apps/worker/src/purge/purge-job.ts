// apps/worker/src/purge/purge-job.ts
//
// Orchestrator purge: verifikasi backup sukses → jalankan DELETE per tabel
// eligible → update purge_runs.

import type { Env } from '../env.js';
import { resolveTargetBackupMonth } from '../backup/backup-month-service.js';
import { findSuccessfulBackupRunForMonth } from '../backup/backup-run-service.js';
import { sendOperationalNotification } from '../notifications/operational-telegram-service.js';
import {
  purgeBlockedMessage,
  purgeFailedMessage,
  purgeStartedMessage,
  purgeSuccessMessage,
} from '../notifications/notification-message-templates.js';
import {
  PURGE_ELIGIBLE_TABLES,
  type PurgeEligibleTable,
} from './purge-safety-service.js';
import { purgeEligibleRows } from './purge-query-service.js';
import type { PurgeJobResult, PurgeTableSummary } from './purge-types.js';
import {
  createOrGetPurgeRun,
  findActivePurgeRunForMonth,
  markPurgeAttemptFailure,
  markPurgeAttemptSuccess,
  markPurgeBlocked,
  markPurgeRunning,
} from './purge-run-service.js';

export function isPurgeEnabled(env: Env): boolean {
  const master = (env.CRON_ENABLED ?? 'true').toLowerCase();
  if (master === 'false' || master === '0' || master === 'no') return false;
  const scoped = (env.CRON_PURGE_ENABLED ?? 'true').toLowerCase();
  return scoped !== 'false' && scoped !== '0' && scoped !== 'no';
}

function requireBackupVerified(env: Env): boolean {
  const raw = (env.PURGE_REQUIRE_BACKUP_VERIFIED ?? 'true').toLowerCase();
  return raw !== 'false' && raw !== '0' && raw !== 'no';
}

export async function runPurgeAfterBackup(
  env: Env,
  options: { targetMonth?: string; now?: number } = {},
): Promise<PurgeJobResult> {
  const now = options.now ?? Date.now();
  const targetMonth = options.targetMonth ?? resolveTargetBackupMonth(env, now);
  const db = env.DB;

  const backupSuccess = await findSuccessfulBackupRunForMonth(db, targetMonth, {
    requireVerified: requireBackupVerified(env),
  });
  if (!backupSuccess) {
    // Tidak ada backup sukses → jangan purge. Kalau purge_run sudah ada,
    // update ke blocked agar terdokumentasi.
    const existing = await findActivePurgeRunForMonth(db, targetMonth);
    if (existing) {
      await markPurgeBlocked(
        db,
        existing.id,
        'Backup belum sukses untuk target_month ini.',
      );
      await sendOperationalNotification(env, {
        type: 'purge.blocked',
        text: purgeBlockedMessage({
          target_month: targetMonth,
          reason: 'Menunggu pencadangan sukses sebelum pembersihan dijalankan.',
        }),
        related_type: 'purge_run',
        related_id: existing.id,
      });
      return {
        target_month: targetMonth,
        run_id: existing.id,
        status: 'blocked_by_backup_failure',
        rows_deleted: existing.rows_deleted,
        per_table: [],
      };
    }
    return {
      target_month: targetMonth,
      run_id: null,
      status: 'skipped',
      rows_deleted: 0,
      per_table: [],
    };
  }

  const runRow = await createOrGetPurgeRun(
    db,
    env,
    targetMonth,
    backupSuccess.id,
  );
  if (runRow.status === 'success') {
    return {
      target_month: targetMonth,
      run_id: runRow.id,
      status: 'success',
      rows_deleted: runRow.rows_deleted,
      per_table: [],
    };
  }
  if (runRow.attempts_today >= runRow.max_attempts_per_day) {
    return {
      target_month: targetMonth,
      run_id: runRow.id,
      status: runRow.status,
      rows_deleted: runRow.rows_deleted,
      per_table: [],
      error_message: 'attempts_today terpenuhi',
    };
  }

  await markPurgeRunning(db, runRow);
  await sendOperationalNotification(env, {
    type: 'purge.started',
    text: purgeStartedMessage({ target_month: targetMonth }),
    related_type: 'purge_run',
    related_id: runRow.id,
  });

  const perTable: PurgeTableSummary[] = [];
  let totalDeleted = 0;
  try {
    for (const table of PURGE_ELIGIBLE_TABLES) {
      const tbl = table as PurgeEligibleTable;
      const result = await purgeEligibleRows(db, tbl, targetMonth);
      totalDeleted += result.rows_deleted;
      perTable.push({
        table_name: tbl,
        rows_deleted: result.rows_deleted,
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'purge_error';
    const { nextStatus } = await markPurgeAttemptFailure(db, runRow, {
      error_message: message,
      responseJson: JSON.stringify({ per_table: perTable }),
    });
    await sendOperationalNotification(env, {
      type: 'purge.failed',
      text: purgeFailedMessage({
        target_month: targetMonth,
        day_index: runRow.day_index,
        error_message: message,
      }),
      related_type: 'purge_run',
      related_id: runRow.id,
    });
    return {
      target_month: targetMonth,
      run_id: runRow.id,
      status: nextStatus,
      rows_deleted: totalDeleted,
      per_table: perTable,
      error_message: message,
    };
  }

  await markPurgeAttemptSuccess(db, runRow, {
    rows_deleted: totalDeleted,
    responseJson: JSON.stringify({ per_table: perTable }),
  });
  await sendOperationalNotification(env, {
    type: 'purge.success',
    text: purgeSuccessMessage({
      target_month: targetMonth,
      rows_deleted: totalDeleted,
    }),
    related_type: 'purge_run',
    related_id: runRow.id,
  });
  return {
    target_month: targetMonth,
    run_id: runRow.id,
    status: 'success',
    rows_deleted: totalDeleted,
    per_table: perTable,
  };
}
