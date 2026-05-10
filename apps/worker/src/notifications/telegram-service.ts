// apps/worker/src/notifications/telegram-service.ts
//
// Thin wrapper di atas Telegram Bot API `sendMessage`. Bot token
// (TELEGRAM_BOT_TOKEN) **tidak pernah** di-log. Mode default plain text untuk
// menghindari pelolosan karakter MarkdownV2.

import type { Env } from '../env.js';

const TELEGRAM_API_URL = 'https://api.telegram.org';
const TELEGRAM_TIMEOUT_MS = 15_000;

export interface TelegramSendResult {
  ok: boolean;
  status: 'sent' | 'skipped' | 'failed';
  error?: string;
  message_id?: number | null;
}

export interface TelegramSendInput {
  chatId: string;
  text: string;
  parseMode?: 'MarkdownV2' | 'HTML' | null;
  disableWebPagePreview?: boolean;
}

export function isTelegramEnabled(env: Env): boolean {
  const master = (env.CRON_TELEGRAM_NOTIFICATIONS_ENABLED ?? 'true').toLowerCase();
  if (master === 'false' || master === '0' || master === 'no') return false;
  const legacy = (env.TELEGRAM_NOTIFICATIONS_ENABLED ?? 'true').toLowerCase();
  return legacy !== 'false' && legacy !== '0' && legacy !== 'no';
}

export function resolveDefaultChatId(env: Env): string | null {
  return env.TELEGRAM_CHAT_ID ?? env.TELEGRAM_DEFAULT_CHAT_ID ?? null;
}

export async function sendTelegramMessage(
  env: Env,
  input: TelegramSendInput,
): Promise<TelegramSendResult> {
  if (!isTelegramEnabled(env)) {
    return { ok: false, status: 'skipped', error: 'disabled_by_env' };
  }
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return { ok: false, status: 'skipped', error: 'bot_token_missing' };
  }
  if (!input.chatId || input.chatId.trim().length === 0) {
    return { ok: false, status: 'skipped', error: 'chat_id_missing' };
  }
  const body: Record<string, unknown> = {
    chat_id: input.chatId,
    text: input.text.slice(0, 4000),
    disable_web_page_preview: input.disableWebPagePreview ?? true,
  };
  if (input.parseMode) body.parse_mode = input.parseMode;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TELEGRAM_TIMEOUT_MS);
  try {
    const response = await fetch(`${TELEGRAM_API_URL}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        ok: false,
        status: 'failed',
        error: `telegram HTTP ${response.status}`,
      };
    }
    const json = (await response.json()) as {
      ok?: boolean;
      result?: { message_id?: number };
      description?: string;
    };
    if (json.ok === false) {
      return {
        ok: false,
        status: 'failed',
        error: json.description ?? 'telegram_error',
      };
    }
    return {
      ok: true,
      status: 'sent',
      message_id: json.result?.message_id ?? null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'network';
    return { ok: false, status: 'failed', error: message };
  } finally {
    clearTimeout(timer);
  }
}
