// apps/worker/src/media/media-retry-service.ts
//
// Orchestrator untuk menjalankan media_delivery_jobs satu per satu. Dipanggil
// dari endpoint internal `POST /internal/media/process`. Tidak dijadwalkan
// lewat cron di Tahap 14 — itu target Tahap 15.

import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { MediaDeliveryJobRow } from '@new-trello/shared';
import type { Env } from '../env.js';
import { uploadToImgBB } from './imgbb-service.js';
import { uploadToImageKit } from './imagekit-service.js';
import { loadMediaConfig, type MediaConfig } from './media-validation.js';
import {
  applyCanonicalUpdate,
  deepLinkForAttachment,
  getAttachmentRow,
  markR2Deleted,
  markUploadFailure,
} from './attachment-service.js';
import {
  buildEnqueueJobStatement,
  loadPendingJobs,
  markJobFailure,
  markJobRunning,
  markJobSuccess,
  type MediaJobType,
} from './media-job-service.js';
import {
  deleteAttachmentObject,
  getAttachmentObject,
} from './r2-storage-service.js';
import { batch } from '../db/d1.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { nowMillis } from '../utils/time.js';
import { ProviderUploadError } from './media-types.js';

const HOUR_MS = 60 * 60 * 1000;

export interface ProcessResult {
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  details: Array<{
    job_id: string;
    job_type: string;
    status: string;
    attachment_id: string;
    message?: string;
  }>;
}

export interface RunProcessorParams {
  db: D1Database;
  bucket?: R2Bucket;
  env: Env;
  maxJobs?: number;
  attachmentId?: string | null;
  jobType?: MediaJobType | null;
}

export async function runMediaProcessor(
  params: RunProcessorParams,
): Promise<ProcessResult> {
  const config = loadMediaConfig(params.env);
  const result: ProcessResult = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };
  const maxJobs = params.maxJobs ?? 5;
  const jobs = await loadPendingJobs(params.db, {
    limit: maxJobs,
    jobType: params.jobType ?? null,
    attachmentId: params.attachmentId ?? null,
  });
  for (const job of jobs) {
    result.processed += 1;
    try {
      switch (job.job_type) {
        case 'upload_to_imgbb':
        case 'upload_to_imagekit': {
          const outcome = await handleProviderUpload(job, params, config);
          result[outcome.counter] += 1;
          result.details.push({
            job_id: job.id,
            job_type: job.job_type,
            status: outcome.status,
            attachment_id: job.attachment_id,
            ...(outcome.message ? { message: outcome.message } : {}),
          });
          break;
        }
        case 'delete_r2_after_success': {
          const outcome = await handleDeleteR2Job(job, params, config);
          result[outcome.counter] += 1;
          result.details.push({
            job_id: job.id,
            job_type: job.job_type,
            status: outcome.status,
            attachment_id: job.attachment_id,
            ...(outcome.message ? { message: outcome.message } : {}),
          });
          break;
        }
        default:
          result.skipped += 1;
          result.details.push({
            job_id: job.id,
            job_type: job.job_type,
            status: 'skipped',
            attachment_id: job.attachment_id,
          });
      }
    } catch (err) {
      result.failed += 1;
      const message = err instanceof Error ? err.message : 'unknown';
      result.details.push({
        job_id: job.id,
        job_type: job.job_type,
        status: 'error',
        attachment_id: job.attachment_id,
        message,
      });
    }
  }
  return result;
}

interface JobOutcome {
  counter: 'succeeded' | 'failed' | 'skipped';
  status: string;
  message?: string;
}

async function handleProviderUpload(
  job: MediaDeliveryJobRow,
  params: RunProcessorParams,
  config: MediaConfig,
): Promise<JobOutcome> {
  const attachment = await getAttachmentRow(params.db, job.attachment_id);
  if (!attachment || attachment.deleted_at !== null) {
    await markJobSuccess(params.db, job.id);
    return { counter: 'skipped', status: 'attachment_missing' };
  }
  // Bila canonical sudah sukses dari provider lain, skip job ini.
  if (
    attachment.canonical_provider === 'imgbb' ||
    attachment.canonical_provider === 'imagekit'
  ) {
    await markJobSuccess(params.db, job.id);
    return { counter: 'skipped', status: 'already_canonicalized' };
  }
  if (!attachment.r2_object_key || !params.bucket) {
    return {
      counter: 'failed',
      status: 'r2_unavailable',
      message: 'R2 object_key tidak tersedia.',
    };
  }
  await markJobRunning(params.db, job.id);
  let r2Object;
  try {
    r2Object = await getAttachmentObject(params.bucket, attachment.r2_object_key);
  } catch (err) {
    const outcome = await markJobFailure(
      params.db,
      job,
      err instanceof Error ? err.message : 'r2.get failed',
    );
    return {
      counter: 'failed',
      status: outcome.nextStatus,
      message: 'Tidak dapat membaca berkas dari R2.',
    };
  }
  if (!r2Object) {
    await markJobFailure(params.db, job, 'r2 object missing');
    return { counter: 'failed', status: 'r2_missing' };
  }
  const buffer = await r2Object.arrayBuffer();
  const blob = new Blob([buffer], { type: attachment.mime_type });

  try {
    const upload =
      job.job_type === 'upload_to_imgbb'
        ? await uploadToImgBB({
            fileBlob: blob,
            filename: attachment.original_filename,
            env: params.env,
            uploadUrl: config.imgbbUploadUrl,
          })
        : await uploadToImageKit({
            fileBlob: blob,
            filename: attachment.original_filename,
            env: params.env,
            uploadUrl: config.imagekitUploadUrl,
          });

    await applyCanonicalUpdate(params.db, {
      attachment_id: attachment.id,
      workspace_id: attachment.workspace_id,
      board_id: attachment.board_id,
      card_id: attachment.card_id,
      canonical_provider: upload.provider,
      canonical_url: upload.url,
      thumbnail_url: upload.thumbnail_url,
      provider_file_id: upload.provider_file_id,
      next_r2_status: 'ready_to_delete',
      actor_id: null,
      actor_name: 'Sistem',
    });

    // Tambahkan job delete R2 yang dijadwalkan.
    await batch(params.db, [
      buildEnqueueJobStatement(params.db, {
        attachment_id: attachment.id,
        workspace_id: attachment.workspace_id,
        board_id: attachment.board_id,
        card_id: attachment.card_id,
        list_id: attachment.list_id,
        job_type: 'delete_r2_after_success',
        scheduled_at: nowMillis() + config.r2DeleteDelayHours * HOUR_MS,
        max_attempts_per_day: config.maxAttemptsPerDay,
        max_retry_days: config.maxRetryDays,
      }),
    ]);

    await markJobSuccess(params.db, job.id);
    return { counter: 'succeeded', status: 'success' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'provider error';
    const failOutcome = await markJobFailure(params.db, job, message);
    await markUploadFailure(params.db, {
      attachment_id: attachment.id,
      provider: job.job_type === 'upload_to_imgbb' ? 'imgbb' : 'imagekit',
      error: message,
      final: failOutcome.nextStatus === 'failed_final',
    });

    if (failOutcome.nextStatus === 'failed_final') {
      // Jika primary gagal final, coba kickoff fallback bila ada.
      if (job.job_type === 'upload_to_imgbb') {
        await batch(params.db, [
          buildEnqueueJobStatement(params.db, {
            attachment_id: attachment.id,
            workspace_id: attachment.workspace_id,
            board_id: attachment.board_id,
            card_id: attachment.card_id,
            list_id: attachment.list_id,
            job_type: 'upload_to_imagekit',
            max_attempts_per_day: config.maxAttemptsPerDay,
            max_retry_days: config.maxRetryDays,
          }),
        ]);
      } else {
        await writeFinalFailureAudit(params.db, attachment, message);
      }
    } else if (err instanceof ProviderUploadError && !err.retryable) {
      await writeFinalFailureAudit(params.db, attachment, message);
    }
    return {
      counter: 'failed',
      status: failOutcome.nextStatus,
      message,
    };
  }
}

async function handleDeleteR2Job(
  job: MediaDeliveryJobRow,
  params: RunProcessorParams,
  config: MediaConfig,
): Promise<JobOutcome> {
  const attachment = await getAttachmentRow(params.db, job.attachment_id);
  if (!attachment) {
    await markJobSuccess(params.db, job.id);
    return { counter: 'skipped', status: 'attachment_missing' };
  }
  if (
    attachment.canonical_provider !== 'imgbb' &&
    attachment.canonical_provider !== 'imagekit'
  ) {
    await markJobFailure(params.db, job, 'canonical_not_ready');
    return {
      counter: 'skipped',
      status: 'canonical_not_ready',
      message: 'Belum ada canonical URL.',
    };
  }
  if (!attachment.canonical_url || !attachment.r2_object_key) {
    await markJobSuccess(params.db, job.id);
    return { counter: 'skipped', status: 'nothing_to_delete' };
  }
  if (!params.bucket) {
    await markJobFailure(params.db, job, 'bucket_unavailable');
    return { counter: 'failed', status: 'bucket_unavailable' };
  }
  // Delay check: dispatcher sudah scheduled_at, tapi double-check.
  if (
    job.next_retry_at !== null &&
    job.next_retry_at > nowMillis()
  ) {
    void config; // disable unused-var warning; config is reserved for future.
    return { counter: 'skipped', status: 'delay_not_elapsed' };
  }
  await markJobRunning(params.db, job.id);
  try {
    await deleteAttachmentObject(params.bucket, attachment.r2_object_key);
    await markR2Deleted(params.db, attachment.id);
    await markJobSuccess(params.db, job.id);
    return { counter: 'succeeded', status: 'success' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'delete failed';
    const failOutcome = await markJobFailure(params.db, job, message);
    return { counter: 'failed', status: failOutcome.nextStatus, message };
  }
}

async function writeFinalFailureAudit(
  db: D1Database,
  attachment: { workspace_id: string; board_id: string; card_id: string; id: string },
  error: string,
): Promise<void> {
  const deepLink = deepLinkForAttachment(attachment);
  await batch(db, [
    buildActivityLogInsert(db, {
      workspace_id: attachment.workspace_id,
      board_id: attachment.board_id,
      entity_type: 'attachment',
      entity_id: attachment.id,
      actor_id: null,
      action_type: 'attachment.processing_failed',
      category: 'attachments',
      summary: 'Lampiran pada kartu gagal diproses.',
      metadata_json: JSON.stringify({
        error: error.slice(0, 200),
      }),
      visibility_scope: 'internal',
      deep_link_uri: deepLink,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: attachment.workspace_id,
      board_id: attachment.board_id,
      entity_type: 'attachment',
      entity_id: attachment.id,
      action: 'updated',
      payload: {
        attachment_id: attachment.id,
        card_id: attachment.card_id,
        upload_status: 'failed_final',
      },
      after: { upload_status: 'failed_final' },
      actor_id: null,
      actor_name: 'Sistem',
      server_revision: null,
      deep_link_uri: deepLink,
    }),
  ]);
}
