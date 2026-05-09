// apps/worker/src/activity/activity-format-service.ts
//
// Format row activity_logs menjadi struktur API yang stabil + aman untuk UI.
// Tidak memformat string kalimat; frontend memakai summary yang sudah ditulis
// saat mutation untuk konsistensi Bahasa Indonesia.

import type {
  ActivityCategory,
  ActivityVisibilityScope,
} from '@new-trello/shared';
import {
  shouldExposeSnapshotJson,
  type ActivityViewerContext,
} from './activity-visibility-service.js';

export interface RawActivityRow {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  actor_id: string | null;
  actor_display_name: string | null;
  actor_photo_url: string | null;
  action_type: string;
  category: ActivityCategory;
  summary: string | null;
  before_json: string | null;
  after_json: string | null;
  metadata_json: string | null;
  visibility_scope: ActivityVisibilityScope;
  deep_link_uri: string | null;
  created_at: number;
}

export interface ActivityLogItem {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  action_type: string;
  category: ActivityCategory;
  summary: string | null;
  actor: {
    id: string | null;
    display_name: string | null;
    photo_url: string | null;
  };
  before_json: string | null;
  after_json: string | null;
  metadata_json: string | null;
  visibility_scope: ActivityVisibilityScope;
  deep_link_uri: string | null;
  created_at: number;
}

/** Deep link yang disimpan di D1 harus relatif (sama aturan dengan envelope
 *  realtime Tahap 12). Fungsi ini memotong URL absolut yang menyelinap. */
export function sanitizeDeepLink(uri: string | null): string | null {
  if (!uri) return null;
  const trimmed = uri.trim();
  if (trimmed.length === 0 || trimmed.length > 1024) return null;
  if (trimmed.includes('://')) return null;
  if (trimmed.startsWith('//')) return null;
  if (!trimmed.startsWith('/')) return null;
  return trimmed;
}

export function toActivityLogItem(
  row: RawActivityRow,
  ctx: ActivityViewerContext,
): ActivityLogItem {
  const exposeJson = shouldExposeSnapshotJson(
    ctx,
    row.action_type,
    row.visibility_scope,
  );
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    board_id: row.board_id,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    action_type: row.action_type,
    category: row.category,
    summary: row.summary,
    actor: {
      id: row.actor_id,
      display_name: row.actor_display_name,
      photo_url: row.actor_photo_url,
    },
    before_json: exposeJson ? row.before_json : null,
    after_json: exposeJson ? row.after_json : null,
    metadata_json: exposeJson ? row.metadata_json : null,
    visibility_scope: row.visibility_scope,
    deep_link_uri: sanitizeDeepLink(row.deep_link_uri),
    created_at: row.created_at,
  };
}
