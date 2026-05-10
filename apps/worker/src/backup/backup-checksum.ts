// apps/worker/src/backup/backup-checksum.ts

import { sha256Hex } from '../utils/crypto.js';

export async function checksumForPayload(
  payload: unknown,
): Promise<string> {
  const serialized = JSON.stringify(payload);
  return `sha256:${await sha256Hex(serialized)}`;
}

export async function checksumForRows(
  tableName: string,
  rows: unknown[],
): Promise<string> {
  return checksumForPayload({ table: tableName, rows });
}
