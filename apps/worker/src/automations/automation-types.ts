// apps/worker/src/automations/automation-types.ts

export type AutomationTriggerType =
  | 'card.moved_to_list'
  | 'card.created_in_list'
  | 'label.added_to_card'
  | 'comment.created';

export type AutomationActionType =
  | 'move_card_to_list'
  | 'move_card_to_board'
  | 'add_label'
  | 'archive_card';

export interface AutomationRow {
  id: string;
  board_id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  enabled: number; // 0 or 1
  trigger_type: AutomationTriggerType;
  trigger_config: string; // JSON
  action_type: AutomationActionType;
  action_config: string; // JSON
  created_by: string;
  created_at: number;
  updated_at: number;
}

export interface AutomationView extends Omit<AutomationRow, 'enabled'> {
  enabled: boolean;
}

export function toAutomationView(row: AutomationRow): AutomationView {
  return { ...row, enabled: row.enabled === 1 };
}

// Trigger configs
export interface TriggerConfigMovedToList {
  list_id: string;
  list_name?: string;
  actor_filter?: 'all' | string; // 'all' or specific user_id
}

export interface TriggerConfigCreatedInList {
  list_id: string;
  list_name?: string;
  actor_filter?: 'all' | string;
}

export interface TriggerConfigLabelAdded {
  label_id: string;
  label_name?: string;
  actor_filter?: 'all' | string;
}

export interface TriggerConfigCommentCreated {
  actor_filter?: 'all' | string;
  match_mode: 'starts_with' | 'contains';
  keyword: string; // case-insensitive match
}

// Action configs
export interface ActionConfigMoveToList {
  target_list_id: string;
  target_list_name?: string;
}

export interface ActionConfigMoveToBoard {
  target_board_id: string;
  target_board_name?: string;
  target_list_id: string;
  target_list_name?: string;
}

export interface ActionConfigAddLabel {
  label_id: string;
  label_name?: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface ActionConfigArchiveCard {}
