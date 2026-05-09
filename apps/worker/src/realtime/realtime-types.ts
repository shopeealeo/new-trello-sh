// apps/worker/src/realtime/realtime-types.ts
//
// Tipe bantuan khusus Worker untuk Tahap 12.

import type { RealtimePublishStatus } from '@new-trello/shared';

export interface PublishSummary {
  total: number;
  published: number;
  failed: number;
  skipped: number;
  /** Event_id yang sebenarnya dipublish pada invocation ini (diagnostic). */
  published_event_ids?: string[];
}

export interface OutboxFetchOptions {
  batchSize: number;
  maxAttempts: number;
}

export interface OutboxRowForPublish {
  id: string;
  event_id: string;
  mutation_id: string | null;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  event_payload_json: string;
  status: RealtimePublishStatus;
  attempts: number;
  created_at: number;
}
