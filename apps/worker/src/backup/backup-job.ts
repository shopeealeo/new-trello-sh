// apps/worker/src/backup/backup-job.ts
//
// Orchestrator pipeline backup: tentukan target month → buat / ambil
// backup_runs → kirim ke GAS → update atribut.

import type { Env } from '../env.js';
import { batch } from '../db/d1.js';
import { sendBackupToGas } from './backup-gas-client.js';
import { buildBackupPayload, estimatePayloadBytes } from './backup-payload-service.js';
import {
  BACKUP_TABLE_SPECS,
  collectRowsForTable,
} from './backup-query-service.js';
import {
  backupFailedAttemptMessage,
  backupFailedFinalMessage,
  backupStartedMessage,
  backupSuccessMessage,
} from '../notifications/notification-message-templates.js';
import { sendOperationalNotification } from '../notifications/operational-telegram-service.js';
import { resolveTargetBackupMonth } from './backup-month-service.js';
import type { BackupRunRow, BackupTablePayload } from './backup-types.js';
import {
  buildBackupItemStatements,
  createOrGetBackupRun,
  markAttemptFailure,
  markAttemptSuccess,
  markBackupFailure,
  markBackupRunning,
  markBackupSuccess,
  markRowsAsBackedUp,
  recordBackupAttemptStart,
  findActiveBackupRunForMonth,
} from './backup-run-service.js';

export interface BackupJobResult {
  target_month: string;
  run_id: string | null;
  status: 'success' | 'failed_for_day' | 'failed_final' | 'pending' | 'skipped';
  rows_exported: number;
  bytes_exported: number;
  error_message?: string;
}

export function isBackupEnabled(env: Env): boolean {
  const master = (env.CRON_ENABLED ?? 'true').toLowerCase();
  if (master === 'false' || master === '0' || master === 'no') return false;
  const scoped = (env.CRON_BACKUP_ENABLED ?? 'true').toLowerCase();
  return scoped !== 'false' && scoped !== '0' && scoped !== 'no';
}

export async function runMonthlyBackupKickoff(
  env: Env,
  options: { targetMonth?: string; now?: number } = {},
): Promise<BackupJobResult> {
  const now = options.now ?? Date.now();
  const targetMonth = options.targetMonth ?? resolveTargetBackupMonth(env, now);
  const run = await createOrGetBackupRun(env.DB, env, targetMonth);
  await sendOperationalNotification(env, {
    type: 'backup.started',
    text: backupStartedMessage({ target_month: targetMonth }),
    related_type: 'backup_run',
    related_id: run.id,
  });
  return executeBackupRun(env, run);
}

export async function runBackupRetry(
  env: Env,
  options: { targetMonth?: string; now?: number } = {},
): Promise<BackupJobResult> {
  const now = options.now ?? Date.now();
  const targetMonth = options.targetMonth ?? resolveTargetBackupMonth(env, now);
  const existing = await findActiveBackupRunForMonth(env.DB, targetMonth);
  if (!existing) {
    // Tidak ada job aktif; buat baru untuk target bulan ini.
    const run = await createOrGetBackupRun(env.DB, env, targetMonth);
    return executeBackupRun(env, run);
  }
  if (existing.status === 'success') {
    return {
      target_month: targetMonth,
      run_id: existing.id,
      status: 'success',
      rows_exported: existing.rows_exported,
      bytes_exported: existing.bytes_exported,
    };
  }
  if (existing.status === 'failed_for_day' && existing.attempts_today === 0) {
    // Kuota reset, bisa retry hari ini.
    return executeBackupRun(env, existing);
  }
  if (existing.status === 'pending' || existing.status === 'running') {
    if (existing.attempts_today < existing.max_attempts_per_day) {
      return executeBackupRun(env, existing);
    }
    return {
      target_month: targetMonth,
      run_id: existing.id,
      status: 'failed_for_day',
      rows_exported: existing.rows_exported,
      bytes_exported: existing.bytes_exported,
    };
  }
  return {
    target_month: targetMonth,
    run_id: existing.id,
    status: existing.status === 'failed_final' ? 'failed_final' : 'skipped',
    rows_exported: existing.rows_exported,
    bytes_exported: existing.bytes_exported,
  };
}

export async function executeBackupRun(
  env: Env,
  runRow: BackupRunRow,
): Promise<BackupJobResult> {
  const db = env.DB;
  const targetMonth = runRow.target_month;
  await markBackupRunning(db, runRow.id);
  const { attempt_id } = await recordBackupAttemptStart(db, runRow);

  // Bangun payload. Kegagalan di sini dianggap gagal attempt (retryable).
  let payload;
  let tables: BackupTablePayload[] = [];
  try {
    // Muat row langsung untuk mengurangi satu kali round-trip + agar attempt
    // menyimpan rows_exported yang akurat.
    for (const spec of BACKUP_TABLE_SPECS) {
      const rows = await collectRowsForTable(db, spec, targetMonth);
      tables.push({
        table_name: spec.table_name,
        columns: spec.columns.slice(),
        rows,
        row_count: rows.length,
        checksum: `placeholder:${spec.table_name}`,
      });
    }
    payload = await buildBackupPayload({
      db,
      env,
      backup_run_id: runRow.id,
      target_month: targetMonth,
    });
    // Payload builder menghitung checksum, pakai hasilnya.
    tables = payload.tables;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'payload_build_failed';
    await markAttemptFailure(db, attempt_id, {
      error_message: message,
      responseJson: null,
    });
    const { nextStatus } = await markBackupFailure(db, runRow, {
      error_message: message,
    });
    await sendOperationalNotification(env, {
      type: nextStatus === 'failed_final' ? 'backup.failed_final' : 'backup.failed_attempt',
      text:
        nextStatus === 'failed_final'
          ? backupFailedFinalMessage({ target_month: targetMonth, error_message: message })
          : backupFailedAttemptMessage({
              target_month: targetMonth,
              day_index: runRow.day_index,
              error_message: message,
            }),
      related_type: 'backup_run',
      related_id: runRow.id,
    });
    return {
      target_month: targetMonth,
      run_id: runRow.id,
      status: nextStatus === 'failed_final' ? 'failed_final' : 'failed_for_day',
      rows_exported: runRow.rows_exported,
      bytes_exported: runRow.bytes_exported,
      error_message: message,
    };
  }

  const rowsExported = tables.reduce((sum, t) => sum + t.row_count, 0);
  const bytesExported = estimatePayloadBytes(payload);

  const gasResult = await sendBackupToGas(env, payload);
  const responseJson = gasResult.response ? JSON.stringify(gasResult.response) : null;
  if (!gasResult.ok) {
    const errorMessage = gasResult.error ?? 'gas_unknown_error';
    await markAttemptFailure(db, attempt_id, {
      error_message: errorMessage,
      responseJson,
    });
    const { nextStatus } = await markBackupFailure(db, runRow, {
      error_message: errorMessage,
    });
    await sendOperationalNotification(env, {
      type: nextStatus === 'failed_final' ? 'backup.failed_final' : 'backup.failed_attempt',
      text:
        nextStatus === 'failed_final'
          ? backupFailedFinalMessage({ target_month: targetMonth, error_message: errorMessage })
          : backupFailedAttemptMessage({
              target_month: targetMonth,
              day_index: runRow.day_index,
              error_message: errorMessage,
            }),
      related_type: 'backup_run',
      related_id: runRow.id,
    });
    return {
      target_month: targetMonth,
      run_id: runRow.id,
      status: nextStatus === 'failed_final' ? 'failed_final' : 'failed_for_day',
      rows_exported: runRow.rows_exported,
      bytes_exported: runRow.bytes_exported,
      error_message: errorMessage,
    };
  }

  // Sukses
  const spreadsheetId =
    gasResult.response && 'spreadsheet_id' in gasResult.response
      ? gasResult.response.spreadsheet_id ?? null
      : null;
  const spreadsheetUrl =
    gasResult.response && 'spreadsheet_url' in gasResult.response
      ? gasResult.response.spreadsheet_url ?? null
      : null;
  const sheetsReturned =
    gasResult.response && 'sheets' in gasResult.response
      ? gasResult.response.sheets ?? []
      : [];
  const rowCountMismatches = detectRowCountMismatches(tables, sheetsReturned);
  const verified = rowCountMismatches.length === 0;
  await markAttemptSuccess(db, attempt_id, {
    rows_exported: rowsExported,
    responseJson,
  });
  const itemStatements = buildBackupItemStatements(
    db,
    runRow.id,
    targetMonth,
    tables,
    'exported',
  );
  await batch(db, itemStatements);
  await markBackupSuccess(db, runRow, {
    rows_exported: rowsExported,
    bytes_exported: bytesExported,
    google_sheet_id: spreadsheetId,
    google_sheet_url: spreadsheetUrl,
    backup_verified: verified,
  });
  // Tandai row sumber sudah backed_up untuk setiap tabel yang relevan.
  for (const spec of BACKUP_TABLE_SPECS) {
    await markRowsAsBackedUp(db, targetMonth, spec.table_name as Parameters<typeof markRowsAsBackedUp>[2]);
  }
  await sendOperationalNotification(env, {
    type: 'backup.success',
    text: backupSuccessMessage({
      target_month: targetMonth,
      rows_exported: rowsExported,
      spreadsheet_url: spreadsheetUrl,
    }),
    related_type: 'backup_run',
    related_id: runRow.id,
  });
  return {
    target_month: targetMonth,
    run_id: runRow.id,
    status: 'success',
    rows_exported: rowsExported,
    bytes_exported: bytesExported,
  };
}

function detectRowCountMismatches(
  sentTables: Array<{ table_name: string; row_count: number }>,
  returnedSheets: Array<{ table_name?: string; row_count?: number }>,
): Array<{ table_name: string; expected: number; actual: number }> {
  const mismatches: Array<{ table_name: string; expected: number; actual: number }> = [];
  if (!Array.isArray(returnedSheets) || returnedSheets.length === 0) {
    // GAS tidak memberi rincian per-sheet → tidak bisa diverifikasi; anggap
    // mismatch supaya admin menyetel spreadsheet_id atau memperbarui GAS.
    for (const s of sentTables) {
      mismatches.push({ table_name: s.table_name, expected: s.row_count, actual: -1 });
    }
    return mismatches;
  }
  const byName = new Map<string, number>();
  for (const sheet of returnedSheets) {
    if (!sheet || typeof sheet.table_name !== 'string') continue;
    byName.set(sheet.table_name, Number(sheet.row_count ?? -1));
  }
  for (const sent of sentTables) {
    const actual = byName.has(sent.table_name)
      ? (byName.get(sent.table_name) as number)
      : -1;
    if (actual !== sent.row_count) {
      mismatches.push({
        table_name: sent.table_name,
        expected: sent.row_count,
        actual,
      });
    }
  }
  return mismatches;
}
