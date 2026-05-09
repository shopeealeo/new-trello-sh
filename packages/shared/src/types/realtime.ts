// packages/shared/src/types/realtime.ts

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

/** Envelope published to Firebase Realtime Database. Mirrors the contract
 *  documented in .kiro/steering/realtime-envelope.md. `schema_version` lets
 *  older clients gracefully fall back to refetch when the shape evolves. */
export interface RealtimeEventEnvelope<TPayload = unknown> {
  event_id: string;
  mutation_id: string | null;
  workspace_id: string;
  board_id: string | null;
  entity_type:
    | 'workspace'
    | 'board'
    | 'list'
    | 'card'
    | 'comment'
    | 'attachment'
    | 'member'
    | 'permission'
    | 'invitation'
    | 'system';
  entity_id: string;
  action:
    | 'created'
    | 'updated'
    | 'moved'
    | 'archived'
    | 'restored'
    | 'deleted'
    | 'commented'
    | 'permission_changed';
  payload: TPayload;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  actor_id: string | null;
  actor_name: string | null;
  server_revision: number | null;
  server_created_at: string; // ISO 8601
  deep_link_uri: string | null;
  schema_version: 1;
}
