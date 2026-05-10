// apps/worker/src/notifications/operational-telegram-service.ts
//
// Lapisan tipis yang mengirim pesan operasional ke Telegram + mencatat baris
// `telegram_notification_logs`. Kegagalan kirim tidak boleh membatalkan job
// utama; semua hasil dilaporkan sebagai return value.

import type { D1Database } from '@cloudflare/workers-types';
import { run } from '../db/d1.js';
import { createId } from '../utils/ids.js';
import { nowMillis, retentionMonthFor } from '../utils/time.js';
import type { Env } from '../env.js';
import {
  isTelegramEnabled,
  resolveDefaultChatId,
  sendTelegramMessage,
} from './telegram-service.js';

export type TelegramMessageType =
  | 'backup.started'
  | 'backup.success'
  | 'backup.failed_attempt'
  | 'backup.failed_final'
  | 'purge.started'
  | 'purge.success'
  | 'purge.failed'
  | 'purge.blocked'
  | 'media.failed_summary'
  | 'realtime.error_summary'
  | 'cron.failure'
  | 'system.notice';

export interface SendOperationalNotificationInput {
  type: TelegramMessageType;
  text: string;
  related_type?: string | null;
  related_id?: string | null;
  chatId?: string | null;
}

export interface OperationalNotificationResult {
  ok: boolean;
  status: 'sent' | 'skipped' | 'failed';
  error?: string;
  log_id: string | null;
}

function truncate(value: string, max = 2000): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export async function sendOperationalNotification(
  env: Env,
  input: SendOperationalNotificationInput,
): Promise<OperationalNotificationResult> {
  const chatId = input.chatId ?? resolveDefaultChatId(env);
  if (!isTelegramEnabled(env) || !chatId) {
    // Tidak mencatat log bila fitur dimatikan sepenuhnya (menghindari
    // kebocoran pesan sensitif ke tabel saat admin sengaja me-nolkan
    // konfigurasi).
    return {
      ok: false,
      status: 'skipped',
      error: !isTelegramEnabled(env) ? 'disabled_by_env' : 'chat_id_missing',
      log_id: null,
    };
  }
  const db = env.DB;
  const logId = createId();
  const createdAt = nowMillis();
  const retentionMonth = retentionMonthFor(createdAt);

  await insertLogRow(db, {
    id: logId,
    chat_id: chatId,
    related_type: input.related_type ?? null,
    related_id: input.related_id ?? null,
    message_type: input.type,
    message_text: truncate(input.text),
    status: 'pending',
    created_at: createdAt,
    retention_month: retentionMonth,
  });

  const sendResult = await sendTelegramMessage(env, {
    chatId,
    text: input.text,
  });
  if (sendResult.ok) {
    await markLogResult(db, logId, 'sent', null);
    return { ok: true, status: 'sent', log_id: logId };
  }
  await markLogResult(db, logId, sendResult.status, sendResult.error ?? null);
  return {
    ok: false,
    status: sendResult.status,
    ...(sendResult.error !== undefined ? { error: sendResult.error } : {}),
    log_id: logId,
  };
}

interface LogRowInsert {
  id: string;
  chat_id: string;
  related_type: string | null;
  related_id: string | null;
  message_type: string;
  message_text: string;
  status: 'pending' | 'sent' | 'failed' | 'skipped';
  created_at: number;
  retention_month: string;
}

async function insertLogRow(db: D1Database, row: LogRowInsert): Promise<void> {
  await run(
    db
      .prepare(
        `INSERT INTO telegram_notification_logs (
           id, workspace_id, related_type, related_id, chat_id,
           message_type, message_text, status, attempts,
           last_error, sent_at, created_at,
           retention_month, backup_status
         ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?, 'not_yet')`,
      )
      .bind(
        row.id,
        row.related_type,
        row.related_id,
        row.chat_id,
        row.message_type,
        row.message_text,
        row.status,
        row.created_at,
        row.retention_month,
      ),
  );
}

async function markLogResult(
  db: D1Database,
  id: string,
  status: 'sent' | 'failed' | 'skipped',
  error: string | null,
): Promise<void> {
  const finished = nowMillis();
  await run(
    db
      .prepare(
        `UPDATE telegram_notification_logs
            SET status = ?,
                attempts = attempts + 1,
                sent_at = CASE WHEN ? = 'sent' THEN ? ELSE sent_at END,
                last_error = ?
          WHERE id = ?`,
      )
      .bind(
        status,
        status,
        finished,
        error ? error.slice(0, 500) : null,
        id,
      ),
  );
}
