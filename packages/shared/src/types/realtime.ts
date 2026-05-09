// packages/shared/src/types/realtime.ts
//
// Tipe row realtime_outbox di D1. Envelope (payload yang ditulis ke Firebase
// RTDB) didefinisikan ulang di `../realtime.ts` sebagai sumber kebenaran
// Tahap 12 — file ini sekarang hanya mengekspor tipe row database.

import type { BackupRowStatus, RealtimeOutboxStatus } from '../enums.js';

/** Row as stored in `realtime_outbox` (D1). */
export interface RealtimeOutboxRow {
  id: string;
  event_id: string;
  mutation_id: string | null;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  event_payload_json: string;
  status: RealtimeOutboxStatus;
  attempts: number;
  last_error: string | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
  retention_month: string;
  backup_status: BackupRowStatus;
  purged_at: number | null;
}
