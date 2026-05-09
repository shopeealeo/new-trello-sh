// apps/worker/src/media/media-job-service.ts
//
// Helper membuat / menjadwal ulang / menandai selesai entri di
// `media_delivery_jobs` yang menjadi dasar retry 3x/hari selama 7 hari.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type { MediaDeliveryJobRow } from '@new-trello/shared';
import { all, one, run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export type MediaJobType =
  | 'upload_to_imgbb'
  | 'upload_to_imagekit'
  | 'delete_r2_after_success';

export interface EnqueueJobInput {
  attachment_id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  list_id: string | null;
  job_type: MediaJobType;
  scheduled_at?: number | null;
  max_attempts_per_day?: number;
  max_retry_days?: number;
}

export function buildEnqueueJobStatement(
  db: D1Database,
  input: EnqueueJobInput,
): D1PreparedStatement {
  const now = nowMillis();
  return db
    .prepare(
      `INSERT INTO media_delivery_jobs (
         id, attachment_id, session_id, workspace_id, board_id, list_id,
         card_id, job_type, target_type, target_id, status,
         attempts_today, total_attempts, day_index,
         max_attempts_per_day, max_retry_days, next_retry_at,
         started_at, finished_at, last_error, created_at, updated_at
       ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, NULL, NULL, 'pending',
         0, 0, 1, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
    )
    .bind(
      createId(),
      input.attachment_id,
      input.workspace_id,
      input.board_id,
      input.list_id,
      input.card_id,
      input.job_type,
      input.max_attempts_per_day ?? 3,
      input.max_retry_days ?? 7,
      input.scheduled_at ?? now,
      now,
      now,
    );
}

export async function enqueueJob(
  db: D1Database,
  input: EnqueueJobInput,
): Promise<void> {
  await run(buildEnqueueJobStatement(db, input));
}

export async function markJobRunning(
  db: D1Database,
  jobId: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE media_delivery_jobs
            SET status = 'running', started_at = ?, updated_at = ?
          WHERE id = ?`,
      )
      .bind(now, now, jobId),
  );
}

export async function markJobSuccess(
  db: D1Database,
  jobId: string,
): Promise<void> {
  const now = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE media_delivery_jobs
            SET status = 'success',
                finished_at = ?,
                last_error = NULL,
                next_retry_at = NULL,
                total_attempts = total_attempts + 1,
                attempts_today = attempts_today + 1,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(now, now, jobId),
  );
}

export interface JobFailureOutcome {
  nextStatus: 'failed_for_day' | 'failed_final' | 'pending';
  nextRetryAt: number | null;
  attemptsToday: number;
  dayIndex: number;
}

export function computeNextRetryState(params: {
  attemptsTodayBefore: number;
  dayIndexBefore: number;
  maxAttemptsPerDay: number;
  maxRetryDays: number;
  now: number;
}): JobFailureOutcome {
  const attemptsToday = params.attemptsTodayBefore + 1;
  let dayIndex = params.dayIndexBefore;
  if (attemptsToday >= params.maxAttemptsPerDay) {
    // Jatah hari ini habis, lanjut besok.
    dayIndex = params.dayIndexBefore + 1;
    if (dayIndex > params.maxRetryDays) {
      return {
        nextStatus: 'failed_final',
        nextRetryAt: null,
        attemptsToday,
        dayIndex: params.dayIndexBefore, // jangan dorong melewati max.
      };
    }
    return {
      nextStatus: 'failed_for_day',
      nextRetryAt: params.now + DAY_MS,
      attemptsToday: 0, // reset untuk hari berikutnya
      dayIndex,
    };
  }
  return {
    nextStatus: 'pending',
    nextRetryAt: params.now + 5 * 60 * 1000, // 5 menit sebelum retry berikutnya
    attemptsToday,
    dayIndex,
  };
}

export async function markJobFailure(
  db: D1Database,
  job: MediaDeliveryJobRow,
  error: string,
): Promise<JobFailureOutcome> {
  const now = nowMillis();
  const outcome = computeNextRetryState({
    attemptsTodayBefore: job.attempts_today,
    dayIndexBefore: job.day_index,
    maxAttemptsPerDay: job.max_attempts_per_day,
    maxRetryDays: job.max_retry_days,
    now,
  });
  await run(
    db
      .prepare(
        `UPDATE media_delivery_jobs
            SET status = ?,
                last_error = ?,
                total_attempts = total_attempts + 1,
                attempts_today = ?,
                day_index = ?,
                next_retry_at = ?,
                finished_at = CASE WHEN ? = 'failed_final' THEN ? ELSE finished_at END,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(
        outcome.nextStatus,
        error.slice(0, 500),
        outcome.attemptsToday,
        outcome.dayIndex,
        outcome.nextRetryAt,
        outcome.nextStatus,
        now,
        now,
        job.id,
      ),
  );
  return outcome;
}

export async function loadPendingJobs(
  db: D1Database,
  params: {
    limit: number;
    jobType?: MediaJobType | null;
    attachmentId?: string | null;
    now?: number;
  },
): Promise<MediaDeliveryJobRow[]> {
  const now = params.now ?? nowMillis();
  const wheres = [
    `status IN ('pending', 'failed_for_day')`,
    `(next_retry_at IS NULL OR next_retry_at <= ?)`,
  ];
  const bound: unknown[] = [now];
  if (params.jobType) {
    wheres.push('job_type = ?');
    bound.push(params.jobType);
  }
  if (params.attachmentId) {
    wheres.push('attachment_id = ?');
    bound.push(params.attachmentId);
  }
  const sql = `SELECT * FROM media_delivery_jobs
                WHERE ${wheres.join(' AND ')}
                ORDER BY created_at ASC
                LIMIT ?`;
  bound.push(params.limit);
  return all<MediaDeliveryJobRow>(db.prepare(sql).bind(...bound));
}

export async function loadJobByIdForTest(
  db: D1Database,
  id: string,
): Promise<MediaDeliveryJobRow | null> {
  return one<MediaDeliveryJobRow>(
    db.prepare('SELECT * FROM media_delivery_jobs WHERE id = ?').bind(id),
  );
}
