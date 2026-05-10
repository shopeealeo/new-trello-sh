// apps/worker/src/backup/backup-payload-service.ts
//
// Membangun payload `BackupPayload` dari daftar tabel + row yang sudah
// dimuat. Memakai checksum SHA-256 pada body JSON agar GAS bisa verifikasi
// integritas.

import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../env.js';
import { checksumForPayload, checksumForRows } from './backup-checksum.js';
import {
  BACKUP_TABLE_SPECS,
  collectRowsForTable,
} from './backup-query-service.js';
import type {
  BackupPayload,
  BackupTablePayload,
  BackupTableSpec,
} from './backup-types.js';

export interface BuildPayloadParams {
  db: D1Database;
  env: Env;
  backup_run_id: string;
  target_month: string;
  specs?: BackupTableSpec[];
  secretOverride?: string | null;
  now?: number;
}

export async function buildBackupPayload(
  params: BuildPayloadParams,
): Promise<BackupPayload> {
  const specs = params.specs ?? BACKUP_TABLE_SPECS;
  const generatedAt = params.now ?? Date.now();
  const tables: BackupTablePayload[] = [];
  let totalRows = 0;
  for (const spec of specs) {
    const rows = await collectRowsForTable(params.db, spec, params.target_month);
    const checksum = await checksumForRows(spec.table_name, rows);
    tables.push({
      table_name: spec.table_name,
      columns: spec.columns.slice(),
      rows,
      row_count: rows.length,
      checksum,
    });
    totalRows += rows.length;
  }
  const secret = params.secretOverride ?? params.env.GAS_BACKUP_SHARED_SECRET ?? '';
  const retentionMode = params.env.DATA_RETENTION_MODE ?? 'safe_current_state';
  const bodyForChecksum = {
    backup_run_id: params.backup_run_id,
    target_month: params.target_month,
    tables: tables.map((t) => ({
      table_name: t.table_name,
      row_count: t.row_count,
      checksum: t.checksum,
    })),
  };
  const overallChecksum = await checksumForPayload(bodyForChecksum);
  return {
    secret,
    backup_run_id: params.backup_run_id,
    target_month: params.target_month,
    generated_at: generatedAt,
    tables,
    metadata: {
      app: 'new-trello',
      schema_version: 1,
      retention_mode: retentionMode,
      row_count: totalRows,
      checksum: overallChecksum,
    },
  };
}

/** Hitung pendekatan ukuran payload dalam byte (string JSON-ified). Dipakai
 *  hanya untuk metrik / pelaporan, bukan pengamanan. */
export function estimatePayloadBytes(payload: BackupPayload): number {
  return new TextEncoder().encode(JSON.stringify(payload)).byteLength;
}
