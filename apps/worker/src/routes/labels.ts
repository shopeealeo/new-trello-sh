// apps/worker/src/routes/labels.ts
//
// Label CRUD + card-label attach/detach endpoints.

import { Hono } from 'hono';
import type { Env } from '../env.js';
import type { AuthVariables } from '../auth/auth-middleware.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import { one } from '../db/d1.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import {
  listBoardLabels,
  createLabel,
  updateLabel,
  deleteLabel,
  listCardLabels,
  attachLabelToCard,
  detachLabelFromCard,
} from '../labels/label-service.js';

type AuthEnv = { Bindings: Env; Variables: AuthVariables };

/** Resolve internal user_id from the authenticated Firebase user. */
async function getUserId(db: D1Database, firebaseUid: string): Promise<string> {
  const row = await one<{ id: string }>(
    db.prepare('SELECT id FROM users WHERE firebase_uid = ? LIMIT 1').bind(firebaseUid),
  );
  if (!row) throw Errors.forbidden('Pengguna tidak ditemukan.');
  return row.id;
}

import type { D1Database } from '@cloudflare/workers-types';

// --- Board-scoped label routes ---
export const boardLabelRoutes = new Hono<AuthEnv>();

// GET /boards/:boardId/labels
boardLabelRoutes.get('/:boardId/labels', requireFirebaseAuth(), async (c) => {
  const boardId = c.req.param('boardId');
  const labels = await listBoardLabels(c.env.DB, boardId);
  return success(c, labels);
});

// POST /boards/:boardId/labels
boardLabelRoutes.post('/:boardId/labels', requireFirebaseAuth(), async (c) => {
  const boardId = c.req.param('boardId');
  const userId = await getUserId(c.env.DB, c.get('firebaseUser').firebaseUid);
  const body = await c.req.json<{ id: string; name: string; color: string; workspace_id: string }>();
  if (!body.id || !body.name || !body.color || !body.workspace_id) {
    throw Errors.validation('Field id, name, color, dan workspace_id wajib diisi.');
  }
  const label = await createLabel(c.env.DB, {
    id: body.id,
    workspace_id: body.workspace_id,
    board_id: boardId,
    name: body.name.trim(),
    color: body.color,
    created_by: userId,
  });
  return success(c, label, 201);
});

// --- Label instance routes ---
export const labelRoutes = new Hono<AuthEnv>();

// PATCH /labels/:labelId
labelRoutes.patch('/:labelId', requireFirebaseAuth(), async (c) => {
  const labelId = c.req.param('labelId');
  const body = await c.req.json<{ name?: string; color?: string }>();
  if (!body.name && !body.color) {
    throw Errors.validation('Setidaknya satu field (name atau color) harus diisi.');
  }
  const patch: { name?: string; color?: string } = {};
  if (body.name) patch.name = body.name.trim();
  if (body.color) patch.color = body.color;
  const label = await updateLabel(c.env.DB, labelId, patch);
  return success(c, label);
});

// DELETE /labels/:labelId
labelRoutes.delete('/:labelId', requireFirebaseAuth(), async (c) => {
  const labelId = c.req.param('labelId');
  const userId = await getUserId(c.env.DB, c.get('firebaseUser').firebaseUid);
  await deleteLabel(c.env.DB, labelId, userId);
  return success(c, { deleted: true });
});

// --- Card-label routes ---
export const cardLabelRoutes = new Hono<AuthEnv>();

// GET /cards/:cardId/labels
cardLabelRoutes.get('/:cardId/labels', requireFirebaseAuth(), async (c) => {
  const cardId = c.req.param('cardId');
  const labels = await listCardLabels(c.env.DB, cardId);
  return success(c, labels);
});

// POST /cards/:cardId/labels
cardLabelRoutes.post('/:cardId/labels', requireFirebaseAuth(), async (c) => {
  const cardId = c.req.param('cardId');
  const userId = await getUserId(c.env.DB, c.get('firebaseUser').firebaseUid);
  const body = await c.req.json<{ label_id: string }>();
  if (!body.label_id) {
    throw Errors.validation('Field label_id wajib diisi.');
  }
  const result = await attachLabelToCard(c.env.DB, {
    cardId,
    labelId: body.label_id,
    userId,
  });
  return success(c, result, 201);
});

// DELETE /cards/:cardId/labels/:labelId
cardLabelRoutes.delete('/:cardId/labels/:labelId', requireFirebaseAuth(), async (c) => {
  const cardId = c.req.param('cardId');
  const labelId = c.req.param('labelId');
  const userId = await getUserId(c.env.DB, c.get('firebaseUser').firebaseUid);
  await detachLabelFromCard(c.env.DB, { cardId, labelId, userId });
  return success(c, { detached: true });
});
