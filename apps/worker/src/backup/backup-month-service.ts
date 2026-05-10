// apps/worker/src/backup/backup-month-service.ts
//
// Membungkus helper lifecycle dari `@new-trello/shared` dengan sumber
// konfigurasi env. Tahap 15 hanya memerlukan "target bulan yang eligible
// dibackup sekarang".

import {
  RETENTION_MONTHS_DEFAULT,
  getTargetBackupMonth,
  normalizeRetentionMonth,
} from '@new-trello/shared';
import type { Env } from '../env.js';

export function resolveRetentionMonths(env: Env): number {
  const raw = env.RETENTION_MONTHS;
  if (!raw) return RETENTION_MONTHS_DEFAULT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return RETENTION_MONTHS_DEFAULT;
  return parsed;
}

export function resolveTargetBackupMonth(
  env: Env,
  now: Date | number = Date.now(),
): string {
  return getTargetBackupMonth(now, resolveRetentionMonths(env));
}

export function currentBackupMonth(now: Date | number = Date.now()): string {
  return normalizeRetentionMonth(now);
}
