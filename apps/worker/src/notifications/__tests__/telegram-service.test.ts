// apps/worker/src/notifications/__tests__/telegram-service.test.ts

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isTelegramEnabled,
  resolveDefaultChatId,
  sendTelegramMessage,
} from '../telegram-service.js';
import type { Env } from '../../env.js';

function envWith(overrides: Partial<Env>): Env {
  return {
    DB: {} as never,
    FIREBASE_PROJECT_ID: 'test',
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('telegram service', () => {
  it('menolak kirim saat token tidak ada', async () => {
    const res = await sendTelegramMessage(
      envWith({ TELEGRAM_CHAT_ID: '12345' }),
      { chatId: '12345', text: 'halo' },
    );
    expect(res.ok).toBe(false);
    expect(res.status).toBe('skipped');
    expect(res.error).toBe('bot_token_missing');
  });

  it('menolak kirim saat notifications dimatikan env', async () => {
    const res = await sendTelegramMessage(
      envWith({
        TELEGRAM_BOT_TOKEN: 'bot-token-xyz',
        TELEGRAM_CHAT_ID: '12345',
        CRON_TELEGRAM_NOTIFICATIONS_ENABLED: 'false',
      }),
      { chatId: '12345', text: 'halo' },
    );
    expect(res.status).toBe('skipped');
    expect(res.error).toBe('disabled_by_env');
  });

  it('memanggil API dan tidak meng-expose token di response', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    (globalThis as unknown as { fetch: typeof fetch }).fetch = vi.fn(
      async (input: RequestInfo | URL, init: RequestInit | undefined) => {
        const url = typeof input === 'string' ? input : input.toString();
        calls.push({ url, init: init ?? {} });
        return new Response(
          JSON.stringify({ ok: true, result: { message_id: 42 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    ) as unknown as typeof fetch;
    const env = envWith({
      TELEGRAM_BOT_TOKEN: 'bot-token-XYZ-123',
      TELEGRAM_CHAT_ID: '12345',
    });
    const res = await sendTelegramMessage(env, {
      chatId: '12345',
      text: 'halo',
    });
    expect(res.ok).toBe(true);
    expect(res.message_id).toBe(42);
    // Pastikan URL memakai token, tapi return value tidak menyimpannya.
    expect(calls[0]?.url).toContain('bot-token-XYZ-123');
    expect(JSON.stringify(res)).not.toContain('bot-token-XYZ-123');
  });

  it('isTelegramEnabled mengikuti env', () => {
    expect(
      isTelegramEnabled(
        envWith({
          CRON_TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
          TELEGRAM_NOTIFICATIONS_ENABLED: 'true',
        }),
      ),
    ).toBe(true);
    expect(
      isTelegramEnabled(
        envWith({ TELEGRAM_NOTIFICATIONS_ENABLED: 'false' }),
      ),
    ).toBe(false);
  });

  it('resolveDefaultChatId memprioritaskan TELEGRAM_CHAT_ID', () => {
    const env = envWith({
      TELEGRAM_CHAT_ID: 'primary',
      TELEGRAM_DEFAULT_CHAT_ID: 'secondary',
    });
    expect(resolveDefaultChatId(env)).toBe('primary');
  });
});
