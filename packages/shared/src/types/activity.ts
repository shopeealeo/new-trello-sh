// packages/shared/src/types/activity.ts

import type {
  ActivityCategory,
  ActivityVisibilityScope,
  BackupRowStatus,
} from '../enums.js';

export interface ActivityLogRow {
  id: string;
  workspace_id: string | null;
  board_id: string | null;
  entity_type: string;
  entity_id: string;
  actor_id: string | null;
  action_type: string;
  category: ActivityCategory;
  summary: string | null;
  before_json: string | null;
  after_json: string | null;
  metadata_json: string | null;
  visibility_scope: ActivityVisibilityScope;
  deep_link_uri: string | null;
  created_at: number;
  retention_month: string;
  backup_status: BackupRowStatus;
  purged_at: number | null;
}
