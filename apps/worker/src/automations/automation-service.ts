// apps/worker/src/automations/automation-service.ts
//
// CRUD untuk board_automations + engine eksekusi trigger.

import type { D1Database } from '@cloudflare/workers-types';
import { all, one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import { nowMillis } from '../utils/time.js';
import type {
  AutomationRow,
  AutomationView,
  AutomationTriggerType,
  AutomationActionType,
} from './automation-types.js';
import { toAutomationView } from './automation-types.js';

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function listAutomationsForBoard(
  db: D1Database,
  boardId: string,
): Promise<AutomationView[]> {
  const rows = await all<AutomationRow>(
    db.prepare('SELECT * FROM board_automations WHERE board_id = ? ORDER BY created_at DESC').bind(boardId),
  );
  return rows.map(toAutomationView);
}

export interface CreateAutomationInput {
  id: string;
  board_id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  trigger_type: AutomationTriggerType;
  trigger_config: Record<string, unknown>;
  action_type: AutomationActionType;
  action_config: Record<string, unknown>;
  created_by: string;
}

export async function createAutomation(
  db: D1Database,
  input: CreateAutomationInput,
): Promise<AutomationView> {
  const now = nowMillis();
  await db
    .prepare(
      `INSERT INTO board_automations
        (id, board_id, workspace_id, name, description, enabled, trigger_type, trigger_config, action_type, action_config, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.id,
      input.board_id,
      input.workspace_id,
      input.name,
      input.description,
      input.trigger_type,
      JSON.stringify(input.trigger_config),
      input.action_type,
      JSON.stringify(input.action_config),
      input.created_by,
      now,
      now,
    )
    .run();

  const row = await one<AutomationRow>(
    db.prepare('SELECT * FROM board_automations WHERE id = ?').bind(input.id),
  );
  if (!row) throw Errors.internal('Gagal membuat otomasi.');
  return toAutomationView(row);
}

export async function toggleAutomation(
  db: D1Database,
  automationId: string,
  enabled: boolean,
): Promise<AutomationView> {
  const now = nowMillis();
  await db
    .prepare('UPDATE board_automations SET enabled = ?, updated_at = ? WHERE id = ?')
    .bind(enabled ? 1 : 0, now, automationId)
    .run();

  const row = await one<AutomationRow>(
    db.prepare('SELECT * FROM board_automations WHERE id = ?').bind(automationId),
  );
  if (!row) throw Errors.forbidden('Otomasi tidak ditemukan.');
  return toAutomationView(row);
}

export async function deleteAutomation(
  db: D1Database,
  automationId: string,
): Promise<void> {
  await db.prepare('DELETE FROM board_automations WHERE id = ?').bind(automationId).run();
}

// ---------------------------------------------------------------------------
// Trigger matching — dipanggil setelah mutation card/label
// ---------------------------------------------------------------------------

export async function findMatchingAutomations(
  db: D1Database,
  boardId: string,
  triggerType: AutomationTriggerType,
  context: { list_id?: string; label_id?: string; actor_id?: string; comment_body?: string },
): Promise<AutomationRow[]> {
  const rows = await all<AutomationRow>(
    db
      .prepare(
        'SELECT * FROM board_automations WHERE board_id = ? AND trigger_type = ? AND enabled = 1',
      )
      .bind(boardId, triggerType),
  );

  // Filter by trigger_config match
  return rows.filter((row) => {
    try {
      const config = JSON.parse(row.trigger_config) as Record<string, unknown>;

      // Actor filter check (applies to all trigger types)
      const actorFilter = (config.actor_filter as string) ?? 'all';
      if (actorFilter !== 'all' && context.actor_id && actorFilter !== context.actor_id) {
        return false;
      }

      switch (triggerType) {
        case 'card.moved_to_list':
        case 'card.created_in_list':
          return config.list_id === context.list_id;
        case 'label.added_to_card':
          return config.label_id === context.label_id;
        case 'comment.created': {
          if (!context.comment_body) return false;
          const matchMode = config.match_mode as string;
          const keyword = (config.keyword as string ?? '').toLowerCase();
          if (!keyword) return false;
          const body = context.comment_body.toLowerCase();
          if (matchMode === 'starts_with') return body.startsWith(keyword);
          if (matchMode === 'contains') return body.includes(keyword);
          return false;
        }
        default:
          return false;
      }
    } catch {
      return false;
    }
  });
}
