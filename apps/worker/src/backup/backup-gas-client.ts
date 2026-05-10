// apps/worker/src/backup/backup-gas-client.ts
//
// Klien HTTP untuk Google Apps Script Web App. URL dan shared secret hanya
// dibaca dari Worker Secret (Env). Header `X-Backup-Secret` dipakai sebagai
// proteksi tambahan; secret juga tercantum di body payload sesuai kontrak
// Tahap 4.

import type { Env } from '../env.js';
import type { BackupPayload, GasResponse } from './backup-types.js';
import { sha256Hex } from '../utils/crypto.js';

const GAS_TIMEOUT_MS = 30_000;

export interface GasClientResult {
  ok: boolean;
  response: GasResponse | null;
  error?: string;
  httpStatus?: number | null;
  url_hash: string | null;
}

export async function computeGasUrlHash(
  env: Env,
): Promise<string | null> {
  const url = env.GAS_BACKUP_WEBAPP_URL;
  if (!url) return null;
  return `sha256:${await sha256Hex(url)}`;
}

export async function sendBackupToGas(
  env: Env,
  payload: BackupPayload,
  options?: {
    fetchFn?: typeof fetch;
  },
): Promise<GasClientResult> {
  const urlHash = await computeGasUrlHash(env);
  const url = env.GAS_BACKUP_WEBAPP_URL;
  const secret = env.GAS_BACKUP_SHARED_SECRET;
  if (!url || !secret) {
    return {
      ok: false,
      response: null,
      error: 'GAS_BACKUP_WEBAPP_URL atau GAS_BACKUP_SHARED_SECRET belum dikonfigurasi.',
      url_hash: urlHash,
    };
  }
  const fetchFn = options?.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GAS_TIMEOUT_MS);
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backup-Secret': secret,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    let parsed: GasResponse | null = null;
    try {
      parsed = (await response.json()) as GasResponse;
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      return {
        ok: false,
        response: parsed,
        error: `gas_http_${response.status}`,
        httpStatus: response.status,
        url_hash: urlHash,
      };
    }
    if (!parsed || !('ok' in parsed)) {
      return {
        ok: false,
        response: parsed,
        error: 'gas_invalid_response',
        httpStatus: response.status,
        url_hash: urlHash,
      };
    }
    if (parsed.ok === false) {
      return {
        ok: false,
        response: parsed,
        error: parsed.error ?? parsed.message ?? 'gas_failure',
        httpStatus: response.status,
        url_hash: urlHash,
      };
    }
    return {
      ok: true,
      response: parsed,
      httpStatus: response.status,
      url_hash: urlHash,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'network';
    return {
      ok: false,
      response: null,
      error: message,
      url_hash: urlHash,
    };
  } finally {
    clearTimeout(timer);
  }
}
