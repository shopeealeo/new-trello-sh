// apps/worker/src/services/activity-log-service.ts
//
// Helper for building activity_log inserts. Full category enforcement lives in
// D1 CHECK constraints. Tahap 5 only needs auth-related events.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import { createId } from '../utils/ids.js';
import { nowMillis, retentionMonthFor } from '../utils/time.js';

export type ActivityCategory =
  | 'comments'
  | 'deletions'
  | 'edits'
  | 'structure_changes'
  | 'movement'
  | 'attachments'
  | 'permissions'
  | 'invitations'
  | 'backups'
  | 'purges'
  | 'system'
  | 'security';

export type ActivityVisibilityScope =
  | 'internal'
  | 'workspace_members'
  | 'board_members'
  | 'external_visible'
  | 'system_only';

export interface ActivityLogInput {
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  actor_id: string | null;
  action_type: string;
  category: ActivityCategory;
  summary: string | null;
  before_json?: string | null;
  after_json?: string | null;
  metadata_json?: string | null;
  visibility_scope?: ActivityVisibilityScope;
  deep_link_uri?: string | null;
}

export function buildActivityLogInsert(
  db: D1Database,
  input: ActivityLogInput,
): D1PreparedStatement {
  const id = createId();
  const created_at = nowMillis();
  const retention_month = retentionMonthFor(created_at);

  return db
    .prepare(
      `INSERT INTO activity_logs (
        id, workspace_id, board_id, entity_type, entity_id,
        actor_id, action_type, category, summary,
        before_json, after_json, metadata_json,
        visibility_scope, deep_link_uri,
        created_at, retention_month, backup_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_yet')`,
    )
    .bind(
      id,
      input.workspace_id,
      input.board_id,
      input.entity_type,
      input.entity_id,
      input.actor_id,
      input.action_type,
      input.category,
      input.summary,
      input.before_json ?? null,
      input.after_json ?? null,
      input.metadata_json ?? null,
      input.visibility_scope ?? 'workspace_members',
      input.deep_link_uri ?? null,
      created_at,
      retention_month,
    );
}
