// apps/worker/src/notifications/__tests__/operational-telegram-dedupe.test.ts
//
// Pastikan dedupe 10 menit bekerja: pesan operasional identik kedua dalam
// window tidak memicu sendTelegramMessage, dan dicatat sebagai `skipped`
// dengan alasan `deduped`.

import { describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import { sendOperationalNotification } from '../operational-telegram-service.js';
import type { Env } from '../../env.js';

function fakeDb(existingSimilarLog: boolean): D1Database {
  const prepare = (sql: string) => {
    return {
      bind() {
        return this;
      },
      async first() {
        if (sql.includes('FROM telegram_notification_logs')) {
          return existingSimilarLog ? { id: 'log-prev' } : null;
        }
        return null;
      },
      async all() {
        return { success: true, results: [] };
      },
      async run() {
        return {};
      },
    };
  };
  return { prepare } as unknown as D1Database;
}

describe('telegram operational dedupe', () => {
  it('skip kirim saat pesan identik sudah ada dalam window', async () => {
    const fetchSpy = vi.fn();
    (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchSpy as unknown as typeof fetch;
    const env: Env = {
      DB: fakeDb(true),
      FIREBASE_PROJECT_ID: 'p',
      TELEGRAM_BOT_TOKEN: 'bot-xxx',
      TELEGRAM_CHAT_ID: '12345',
      TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
      TELEGRAM_DEDUPE_WINDOW_SECONDS: '600',
    };
    const result = await sendOperationalNotification(env, {
      type: 'backup.failed_attempt',
      text: 'duplicate',
      related_type: 'backup_run',
      related_id: 'run-1',
    });
    expect(result.status).toBe('skipped');
    expect(result.error).toBe('deduped');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('tetap kirim saat tidak ada pesan sebelumnya dalam window', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
      }),
    );
    (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchSpy as unknown as typeof fetch;
    const env: Env = {
      DB: fakeDb(false),
      FIREBASE_PROJECT_ID: 'p',
      TELEGRAM_BOT_TOKEN: 'bot-xxx',
      TELEGRAM_CHAT_ID: '12345',
      TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
      TELEGRAM_DEDUPE_WINDOW_SECONDS: '600',
    };
    const result = await sendOperationalNotification(env, {
      type: 'backup.failed_attempt',
      text: 'fresh',
      related_type: 'backup_run',
      related_id: 'run-2',
    });
    expect(result.status).toBe('sent');
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('tipe kritikal backup.failed_final selalu dikirim meski ada log sebelumnya', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
      }),
    );
    (globalThis as unknown as { fetch: typeof fetch }).fetch = fetchSpy as unknown as typeof fetch;
    const env: Env = {
      DB: fakeDb(true),
      FIREBASE_PROJECT_ID: 'p',
      TELEGRAM_BOT_TOKEN: 'bot-xxx',
      TELEGRAM_CHAT_ID: '12345',
      TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
      TELEGRAM_DEDUPE_WINDOW_SECONDS: '600',
    };
    const result = await sendOperationalNotification(env, {
      type: 'backup.failed_final',
      text: 'critical',
      related_type: 'backup_run',
      related_id: 'run-3',
    });
    expect(result.status).toBe('sent');
    expect(fetchSpy).toHaveBeenCalled();
  });
});
