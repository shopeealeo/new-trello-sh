// apps/worker/src/cron/cron-types.ts

/** job_type yang didukung `cron_job_runs` (CHECK constraint dari Tahap 4). */
export type CronJobTypeDb =
  | 'monthly_backup'
  | 'daily_backup_retry'
  | 'purge_after_backup'
  | 'mark_expired_invitations'
  | 'outbox_retry';

/** Nama logis job yang dijalankan dispatcher Tahap 15. Beberapa di antaranya
 *  dipetakan ke enum yang sama di DB (`outbox_retry`, `purge_after_backup`),
 *  sementara yang lain (`media_processor`, `realtime_publisher`, `cleanup`)
 *  dipetakan ke enum terdekat agar tetap lolos CHECK constraint. */
export type CronJobName =
  | 'realtime_publisher'
  | 'media_processor'
  | 'monthly_backup'
  | 'daily_backup_retry'
  | 'purge_after_backup'
  | 'cleanup_finished_jobs';

/** Mapping dari nama logis → enum yang diterima kolom `cron_job_runs.job_type`. */
export const CRON_JOB_DB_MAPPING: Record<CronJobName, CronJobTypeDb> = {
  realtime_publisher: 'outbox_retry',
  media_processor: 'outbox_retry',
  monthly_backup: 'monthly_backup',
  daily_backup_retry: 'daily_backup_retry',
  purge_after_backup: 'purge_after_backup',
  cleanup_finished_jobs: 'outbox_retry',
};

export interface CronJobResult {
  name: CronJobName;
  status: 'success' | 'failed' | 'skipped';
  durationMs: number;
  metadata?: Record<string, unknown>;
  errorMessage?: string;
}

export interface ScheduledDispatchSummary {
  cron: string;
  started_at: number;
  finished_at: number;
  jobs: CronJobResult[];
}
