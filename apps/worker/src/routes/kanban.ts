// apps/worker/src/routes/kanban.ts
//
// GET /boards/:boardId/kanban — snapshot satu papan beserta list + card.

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  requirePermission,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { getKanbanSnapshot } from '../kanban/kanban-service.js';

export const kanbanRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
kanbanRoutes.use('*', requireFirebaseAuth());

kanbanRoutes.get(
  '/:boardId/kanban',
  requirePermission('board.view', (c) => ({ board_id: c.req.param('boardId') })),
  async (c) => {
    const subject = await loadPermissionSubject(c);
    const includeArchived = c.req.query('include_archived') === 'true';
    const snapshot = await getKanbanSnapshot({
      db: c.env.DB,
      userId: subject.user_id,
      boardId: c.req.param('boardId'),
      includeArchived,
    });
    return success(c, snapshot);
  },
);
