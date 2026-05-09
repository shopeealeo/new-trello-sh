// packages/shared/src/types/kanban.ts

import type {
  AttachmentProvider,
  CardPriority,
  CardStatus,
  CommentVisibilityScope,
} from '../enums.js';

export interface ListRow {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  position: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface CardRow {
  id: string;
  workspace_id: string;
  board_id: string;
  list_id: string;
  title: string;
  description: string | null;
  position: string;
  status: CardStatus;
  priority: CardPriority | null;
  due_at: number | null;
  completed_at: number | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  archived_by: string | null;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface CardAssigneeRow {
  id: string;
  card_id: string;
  user_id: string;
  assigned_by: string | null;
  assigned_at: number;
  removed_at: number | null;
  removed_by: string | null;
}

export interface LabelRow {
  id: string;
  workspace_id: string;
  board_id: string;
  name: string;
  color: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
}

export interface CardLabelRow {
  id: string;
  card_id: string;
  label_id: string;
  attached_by: string | null;
  attached_at: number;
  removed_at: number | null;
  removed_by: string | null;
}

export interface ChecklistRow {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  title: string;
  position: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface ChecklistItemRow {
  id: string;
  checklist_id: string;
  card_id: string;
  text: string;
  position: string;
  is_done: 0 | 1;
  done_by: string | null;
  done_at: number | null;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface CommentRow {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  body: string;
  visibility_scope: CommentVisibilityScope;
  created_by: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}

export interface AttachmentRow {
  id: string;
  workspace_id: string;
  board_id: string;
  card_id: string;
  provider: AttachmentProvider;
  provider_file_id: string | null;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  url: string;
  thumbnail_url: string | null;
  visibility_scope: CommentVisibilityScope;
  uploaded_by: string;
  created_at: number;
  deleted_at: number | null;
  deleted_by: string | null;
  server_revision: number;
}
