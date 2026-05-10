// apps/worker/src/purge/purge-types.ts

export type PurgeStatus =
  | 'pending'
  | 'running'
  | 'success'
  | 'failed_for_day'
  | 'failed_final'
  | 'blocked_by_backup_failure'
  | 'skipped';

export interface PurgeRunRow {
  id: string;
  target_month: string;
  status: PurgeStatus;
  backup_run_id: string | null;
  day_index: number;
  attempts_today: number;
  total_attempts: number;
  max_attempts_per_day: number;
  max_retry_days: number;
  rows_deleted: number;
  purge_started_at: number | null;
  purge_completed_at: number | null;
  last_error: string | null;
  created_at: number;
  updated_at: number;
}

export interface PurgeTableSummary {
  table_name: string;
  rows_deleted: number;
  skipped_reason?: string | null;
}

export interface PurgeJobResult {
  target_month: string;
  run_id: string | null;
  status: PurgeStatus;
  rows_deleted: number;
  per_table: PurgeTableSummary[];
  error_message?: string;
}
