// apps/web/src/lib/api/automation-api.ts

import { apiDelete, apiGet, apiPatch, apiPost, createMutationId } from './client.js';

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

export interface AutomationView {
  id: string;
  board_id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger_type: AutomationTriggerType;
  trigger_config: string;
  action_type: AutomationActionType;
  action_config: string;
  created_by: string;
  created_at: number;
  updated_at: number;
}

export function listBoardAutomations(
  boardId: string,
): Promise<{ automations: AutomationView[] }> {
  return apiGet<{ automations: AutomationView[] }>(`/boards/${boardId}/automations`);
}

export interface CreateAutomationInput {
  name: string;
  description?: string | null;
  trigger_type: AutomationTriggerType;
  trigger_config: Record<string, unknown>;
  action_type: AutomationActionType;
  action_config: Record<string, unknown>;
}

export function createBoardAutomation(
  boardId: string,
  input: CreateAutomationInput,
): Promise<{ automation: AutomationView }> {
  return apiPost<{ automation: AutomationView }>(`/boards/${boardId}/automations`, {
    id: createMutationId(),
    ...input,
  });
}

export function toggleBoardAutomation(
  automationId: string,
  enabled: boolean,
): Promise<{ automation: AutomationView }> {
  return apiPatch<{ automation: AutomationView }>(`/automations/${automationId}/toggle`, { enabled });
}

export function deleteBoardAutomation(
  automationId: string,
): Promise<{ message: string }> {
  return apiDelete<{ message: string }>(`/automations/${automationId}`);
}
