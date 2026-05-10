// apps/worker/src/routes/permissions.ts

import { Hono } from 'hono';
import type { Env } from '../env.js';
import { requireFirebaseAuth } from '../auth/auth-middleware.js';
import {
  loadPermissionSubject,
  type PermissionVariables,
} from '../permissions/permission-middleware.js';
import { getEffectivePermissions } from '../permissions/effective-permissions-service.js';
import { success } from '../http/response.js';

export const permissionRoutes = new Hono<{
  Bindings: Env;
  Variables: PermissionVariables;
}>();

permissionRoutes.use('*', requireFirebaseAuth());

permissionRoutes.get('/effective', async (c) => {
  const subject = await loadPermissionSubject(c);
  const context = {
    workspace_id: c.req.query('workspace_id') ?? null,
    board_id: c.req.query('board_id') ?? null,
    card_id: c.req.query('card_id') ?? null,
    chat_room_id: c.req.query('chat_room_id') ?? null,
  };
  const effective = await getEffectivePermissions({
    db: c.env.DB,
    subject,
    context,
  });
  const permissions = Object.assign({}, ...Object.values(effective));
  return success(c, {
    permissions,
    is_master_account: subject.is_master_account === true,
    user_id: subject.user_id,
    context,
  });
});
