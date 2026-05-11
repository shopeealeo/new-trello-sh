// apps/worker/src/routes/automations.ts
//
// CRUD endpoint untuk board_automations.
// Hanya akun master yang bisa create/update/delete automation.

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import { loadPermissionSubject, type PermissionVariables } from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { parseRequestJson } from '../utils/json.js';
import {
  listAutomationsForBoard,
  createAutomation,
  toggleAutomation,
  deleteAutomation,
} from '../automations/automation-service.js';
import type { AutomationTriggerType, AutomationActionType } from '../automations/automation-types.js';

const VALID_TRIGGERS: AutomationTriggerType[] = [
  'card.moved_to_list',
  'card.created_in_list',
  'label.added_to_card',
  'comment.created',
];

const VALID_ACTIONS: AutomationActionType[] = [
  'move_card_to_list',
  'move_card_to_board',
  'add_label',
  'archive_card',
];

export const automationRoutes = new Hono<{ Bindings: Env; Variables: PermissionVariables }>();

automationRoutes.use('*', requireFirebaseAuth());

// GET /boards/:boardId/automations — list semua automation di board
automationRoutes.get('/boards/:boardId/automations', async (c) => {
  const boardId = c.req.param('boardId');
  const automations = await listAutomationsForBoard(c.env.DB, boardId);
  return success(c, { automations });
});

// POST /boards/:boardId/automations — buat automation baru (hanya master)
automationRoutes.post('/boards/:boardId/automations', async (c) => {
  const subject = await loadPermissionSubject(c);

  // Cek apakah user adalah master account
  if (!subject.is_master_account) {
    throw Errors.forbidden('Hanya Akun Master yang dapat membuat otomasi.');
  }

  const boardId = c.req.param('boardId');
  const body = await parseRequestJson(c) as Record<string, unknown>;

  // Validate required fields
  if (!body.id || typeof body.id !== 'string') throw Errors.validation('id wajib diisi.');
  if (!body.name || typeof body.name !== 'string') throw Errors.validation('name wajib diisi.');
  if (!body.trigger_type || !VALID_TRIGGERS.includes(body.trigger_type as AutomationTriggerType)) {
    throw Errors.validation('trigger_type tidak valid.');
  }
  if (!body.action_type || !VALID_ACTIONS.includes(body.action_type as AutomationActionType)) {
    throw Errors.validation('action_type tidak valid.');
  }
  if (!body.trigger_config || typeof body.trigger_config !== 'object') {
    throw Errors.validation('trigger_config wajib berupa objek.');
  }
  if (!body.action_config || typeof body.action_config !== 'object') {
    throw Errors.validation('action_config wajib berupa objek.');
  }

  // Get workspace_id from board
  const board = await c.env.DB
    .prepare('SELECT workspace_id FROM boards WHERE id = ? AND deleted_at IS NULL')
    .bind(boardId)
    .first<{ workspace_id: string }>();
  if (!board) throw Errors.forbidden('Papan tidak ditemukan.');

  const automation = await createAutomation(c.env.DB, {
    id: body.id as string,
    board_id: boardId,
    workspace_id: board.workspace_id,
    name: body.name as string,
    description: (body.description as string) ?? null,
    trigger_type: body.trigger_type as AutomationTriggerType,
    trigger_config: body.trigger_config as Record<string, unknown>,
    action_type: body.action_type as AutomationActionType,
    action_config: body.action_config as Record<string, unknown>,
    created_by: subject.user_id,
  });

  return success(c, { automation }, 201);
});

// PATCH /automations/:automationId/toggle — enable/disable
automationRoutes.patch('/automations/:automationId/toggle', async (c) => {
  const subject = await loadPermissionSubject(c);
  if (!subject.is_master_account) {
    throw Errors.forbidden('Hanya Akun Master yang dapat mengubah otomasi.');
  }

  const automationId = c.req.param('automationId');
  const body = await parseRequestJson(c) as Record<string, unknown>;
  if (typeof body.enabled !== 'boolean') throw Errors.validation('enabled wajib boolean.');

  const automation = await toggleAutomation(c.env.DB, automationId, body.enabled);
  return success(c, { automation });
});

// DELETE /automations/:automationId — hapus automation
automationRoutes.delete('/automations/:automationId', async (c) => {
  const subject = await loadPermissionSubject(c);
  if (!subject.is_master_account) {
    throw Errors.forbidden('Hanya Akun Master yang dapat menghapus otomasi.');
  }

  const automationId = c.req.param('automationId');
  await deleteAutomation(c.env.DB, automationId);
  return success(c, { message: 'Otomasi berhasil dihapus.' });
});
