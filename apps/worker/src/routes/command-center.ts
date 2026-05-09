// apps/worker/src/routes/command-center.ts
//
// Pencarian Pusat Perintah. Endpoint read-only; tidak ada destructive action
// di Tahap 13. Navigasi dilakukan frontend memakai `deep_link_uri` relatif.

import { Hono } from 'hono';
import { validateCommandSearchQuery } from '@new-trello/shared';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { success } from '../http/response.js';
import { searchCommandCenter } from '../command/command-search-service.js';

export const commandCenterRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();
commandCenterRoutes.use('*', requireFirebaseAuth());

commandCenterRoutes.get('/search', async (c) => {
  const subject = await loadPermissionSubject(c);
  const raw: Record<string, string | undefined> = {};
  for (const key of ['q', 'workspace_id', 'board_id', 'limit']) {
    const value = c.req.query(key);
    if (value !== undefined) raw[key] = value;
  }
  const filters = validateCommandSearchQuery(raw);
  const result = await searchCommandCenter({
    db: c.env.DB,
    userId: subject.user_id,
    query: filters.q,
    workspaceId: filters.workspace_id,
    boardId: filters.board_id,
    limit: filters.limit,
  });
  return success(c, result);
});
