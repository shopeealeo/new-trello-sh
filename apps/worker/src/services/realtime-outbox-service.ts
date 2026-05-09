// apps/worker/src/services/realtime-outbox-service.ts
//
// Builds INSERT statements for realtime_outbox. The publisher (Tahap 12) will
// later pick up 'pending' rows and forward them to Firebase RTDB.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type {
  RealtimeAction,
  RealtimeEntityType,
  RealtimeEventEnvelope,
} from '@new-trello/shared';
import { createId } from '../utils/ids.js';
import { nowMillis, retentionMonthFor } from '../utils/time.js';

export type OutboxEventEnvelope<
  TPayload extends Record<string, unknown> = Record<string, unknown>,
> = RealtimeEventEnvelope<TPayload>;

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
    schema_version: 1,
    event_id: createId(),
    mutation_id: input.mutation_id ?? null,
    // Publisher akan menolak outbox row yang workspace_id-nya null (system-only),
    // namun builder tetap menulis nilai mentah ke DB untuk keperluan audit.
    // Envelope di JSON dinormalkan menjadi string; kalau null, publisher akan
    // menandai skipped saat validasi.
    workspace_id: (input.workspace_id ?? '') as string,
    board_id: input.board_id,
    entity_type: input.entity_type as RealtimeEntityType,
    entity_id: input.entity_id,
    action: input.action as RealtimeAction,
    payload: input.payload,
    before: input.before ?? {},
    after: input.after ?? {},
    actor_id: input.actor_id,
    actor_name: input.actor_name,
    server_revision: input.server_revision,
    server_created_at: createdAtMillis,
    deep_link_uri: input.deep_link_uri ?? null,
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
