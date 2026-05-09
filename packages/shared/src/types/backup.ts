// packages/shared/src/types/backup.ts

import type { BackupStatus } from '../enums.js';

export interface BackupRunRow {
  id: string;
  backup_month: string;   // 'YYYY-MM' — when the run fires
  target_month: string;   // 'YYYY-MM' — month being backed up
  status: BackupStatus;
  day_index: number;
  attempts_today: number;
  total_attempts: number;
  max_attempts_per_day: number;
  max_retry_days: number;
  gas_webapp_url_hash: string | null;
  google_sheet_id: string | null;
  google_sheet_url: string | null;
  rows_exported: number;
  bytes_exported: number;
  backup_started_at: number | null;
  backup_completed_at: number | null;
  backup_verified: 0 | 1;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface BackupRunAttemptRow {
  id: string;
  backup_run_id: string;
  attempt_number: number;
  day_index: number;
  status: 'running' | 'success' | 'failed' | 'skipped';
  started_at: number;
  finished_at: number | null;
  rows_exported: number;
  error_message: string | null;
  response_json: string | null;
}

export interface BackupItemRow {
  id: string;
  backup_run_id: string;
  table_name: string;
  target_month: string;
  row_count: number;
  status: 'pending' | 'exported' | 'failed' | 'skipped';
  exported_at: number | null;
  checksum: string | null;
  error_message: string | null;
}

// ---------------------------------------------------------------------------
// Worker → Google Apps Script Web App payload contract.
// See docs/tahap-4-backup-gas-telegram-contract.md for full rationale.
// ---------------------------------------------------------------------------

export interface GasBackupPayload {
  secret: string;
  backup_run_id: string;
  target_month: string; // 'YYYY-MM'
  workspace_id: string | null;
  tables: Array<{
    table_name: string;
    columns: string[];
    rows: Array<Record<string, unknown>>;
  }>;
  metadata: {
    generated_at: number;
    row_count: number;
    checksum: string;
  };
}

export interface GasBackupResponseSuccess {
  ok: true;
  spreadsheet_id: string;
  spreadsheet_url: string;
  sheets: Array<{
    table_name: string;
    row_count: number;
  }>;
}

export interface GasBackupResponseFailure {
  ok: false;
  error: string;
  message: string;
}

export type GasBackupResponse =
  | GasBackupResponseSuccess
  | GasBackupResponseFailure;
