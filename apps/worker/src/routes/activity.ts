// apps/worker/src/routes/activity.ts
//
// Endpoint `GET` activity log per workspace / board / card. Setiap endpoint
// memeriksa permission via requirePermission + memuat `ActivityViewerContext`
// agar filter visibility_scope + kategori tepat.

import { Hono } from 'hono';
import { validateActivityQuery } from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { Errors } from '../http/errors.js';
import { one } from '../db/d1.js';
import { queryActivity } from '../activity/activity-query-service.js';
import {
  buildViewerContextForBoard,
  buildViewerContextForWorkspace,
} from '../activity/activity-context.js';

function rawQuery(c: import('hono').Context): Record<string, string | undefined> {
  const raw: Record<string, string | undefined> = {};
  for (const key of [
    'category',
    'entity_type',
    'entity_id',
    'actor_id',
    'q',
    'from',
    'to',
    'limit',
    'cursor',
  ]) {
    const v = c.req.query(key);
    if (v !== undefined) raw[key] = v;
  }
  return raw;
}

// -----------------------------------------------------------------------------
// Workspace scope — mounted at /workspaces/:workspaceId/activity
// -----------------------------------------------------------------------------

export const workspaceActivityRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
workspaceActivityRoutes.use('*', requireFirebaseAuth());

workspaceActivityRoutes.get(
  '/:workspaceId/activity',
  requirePermission('workspace.view', (c) => ({
    workspace_id: c.req.param('workspaceId'),
  })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const filters = validateActivityQuery(rawQuery(c));
    const ctx = await buildViewerContextForWorkspace({
      db: c.env.DB,
      subject,
      workspaceId: c.req.param('workspaceId'),
    });
    const result = await queryActivity({
      db: c.env.DB,
      scope: { kind: 'workspace', workspace_id: c.req.param('workspaceId') },
      filters,
      viewer: ctx,
    });
    return success(c, result);
  },
);

// -----------------------------------------------------------------------------
// Board scope — mounted at /boards/:boardId/activity
// -----------------------------------------------------------------------------

export const boardActivityRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
boardActivityRoutes.use('*', requireFirebaseAuth());

boardActivityRoutes.get(
  '/:boardId/activity',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const filters = validateActivityQuery(rawQuery(c));
    const { ctx } = await buildViewerContextForBoard({
      db: c.env.DB,
      subject,
      boardId: c.req.param('boardId'),
    });
    const result = await queryActivity({
      db: c.env.DB,
      scope: { kind: 'board', board_id: c.req.param('boardId') },
      filters,
      viewer: ctx,
    });
    return success(c, result);
  },
);

// -----------------------------------------------------------------------------
// Card scope — mounted at /cards/:cardId/activity
// -----------------------------------------------------------------------------

export const cardActivityRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
cardActivityRoutes.use('*', requireFirebaseAuth());

cardActivityRoutes.get(
  '/:cardId/activity',
  requirePermission('card.view', (c) => ({ card_id: c.req.param('cardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const filters = validateActivityQuery(rawQuery(c));
    const card = await one<{ board_id: string }>(
      c.env.DB
        .prepare(
          `SELECT board_id FROM cards WHERE id = ? AND deleted_at IS NULL`,
        )
        .bind(c.req.param('cardId')),
    );
    if (!card) {
      throw Errors.forbidden('Kartu tidak ditemukan atau Anda tidak memiliki akses.');
    }
    const { ctx } = await buildViewerContextForBoard({
      db: c.env.DB,
      subject,
      boardId: card.board_id,
    });
    const result = await queryActivity({
      db: c.env.DB,
      scope: {
        kind: 'card',
        card_id: c.req.param('cardId'),
        board_id: card.board_id,
      },
      filters,
      viewer: ctx,
    });
    return success(c, result);
  },
);
