// apps/worker/src/backup/backup-types.ts

export type BackupStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'failed_for_day'
  | 'failed_final'
  | 'skipped';

export interface BackupRunRow {
  id: string;
  backup_month: string;
  target_month: string;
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

export interface BackupTablePayload {
  table_name: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  row_count: number;
  checksum: string;
}

export interface BackupPayload {
  secret: string;
  backup_run_id: string;
  target_month: string;
  generated_at: number;
  tables: BackupTablePayload[];
  metadata: {
    app: 'new-trello';
    schema_version: number;
    retention_mode: string;
    row_count: number;
    checksum: string;
  };
}

export interface BackupTableSpec {
  table_name: string;
  columns: string[];
  selectSql: string;
}

export interface GasSuccessResponse {
  ok: true;
  spreadsheet_id?: string | null;
  spreadsheet_url?: string | null;
  sheets?: Array<{ table_name: string; row_count: number }>;
}

export interface GasFailureResponse {
  ok: false;
  error?: string | null;
  message?: string | null;
}

export type GasResponse = GasSuccessResponse | GasFailureResponse;
