// apps/worker/src/services/realtime-outbox-service.ts
//
// Builds INSERT statements for realtime_outbox. The publisher (Tahap 12) will
// later pick up 'pending' rows and forward them to Firebase RTDB.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { createId } from '../utils/ids.js';
import { nowMillis, retentionMonthFor } from '../utils/time.js';

export interface OutboxEventEnvelope<TPayload = Record<string, unknown>> {
  event_id: string;
  mutation_id: string | null;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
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

export interface RealtimeOutboxInput<TPayload = Record<string, unknown>> {
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  payload: TPayload;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actor_id: string | null;
  actor_name: string | null;
  server_revision: number | null;
  deep_link_uri?: string | null;
  mutation_id?: string | null;
}

export function buildEventEnvelope<T extends Record<string, unknown>>(
  input: RealtimeOutboxInput<T>,
  createdAtMillis: number,
): OutboxEventEnvelope<T> {
  return {
    event_id: createId(),
    mutation_id: input.mutation_id ?? null,
    workspace_id: input.workspace_id,
    board_id: input.board_id,
    entity_type: input.entity_type,
    entity_id: input.entity_id,
    action: input.action,
    payload: input.payload,
    before: input.before ?? {},
    after: input.after ?? {},
    actor_id: input.actor_id,
    actor_name: input.actor_name,
    server_revision: input.server_revision,
    server_created_at: new Date(createdAtMillis).toISOString(),
    deep_link_uri: input.deep_link_uri ?? null,
    schema_version: 1,
  };
}

export function buildRealtimeOutboxInsert<T extends Record<string, unknown>>(
  db: D1Database,
  input: RealtimeOutboxInput<T>,
): D1PreparedStatement {
  const created_at = nowMillis();
  const retention_month = retentionMonthFor(created_at);
  const envelope = buildEventEnvelope(input, created_at);

  return db
    .prepare(
      `INSERT INTO realtime_outbox (
        id, event_id, mutation_id, workspace_id, board_id,
        entity_type, entity_id, action, event_payload_json,
        status, attempts, created_at, updated_at,
        retention_month, backup_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, 'not_yet')`,
    )
    .bind(
      createId(),
      envelope.event_id,
      envelope.mutation_id,
      envelope.workspace_id,
      envelope.board_id,
      envelope.entity_type,
      envelope.entity_id,
      envelope.action,
      JSON.stringify(envelope),
      created_at,
      created_at,
      retention_month,
    );
}
