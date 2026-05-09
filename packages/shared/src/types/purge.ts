// packages/shared/src/types/purge.ts

import type { PurgeStatus } from '../enums.js';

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

export interface PurgeRunAttemptRow {
  id: string;
  purge_run_id: string;
  attempt_number: number;
  day_index: number;
  status: 'running' | 'success' | 'failed' | 'skipped';
  started_at: number;
  finished_at: number | null;
  rows_deleted: number;
  error_message: string | null;
  response_json: string | null;
}
