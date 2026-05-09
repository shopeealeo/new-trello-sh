// apps/worker/src/context/workspace-context.ts

import type { D1Database } from '@cloudflare/workers-types';
import { all, one } from '../db/d1.js';
import type {
  LoadedPermissionContext,
  LoadedPermissionOverride,
  LoadedWorkspace,
  LoadedWorkspaceMember,
} from '../permissions/permission-types.js';

export async function loadWorkspaceContext(
  db: D1Database,
  userId: string,
  workspaceId: string,
): Promise<Pick<LoadedPermissionContext, 'workspace' | 'workspaceMember' | 'workspaceOverrides'>> {
  const workspace = await one<LoadedWorkspace>(
    db
      .prepare(
        `SELECT id, name, slug, deleted_at, archived_at, created_by
           FROM workspaces WHERE id = ?`,
      )
      .bind(workspaceId),
  );

  const workspaceMember = await one<LoadedWorkspaceMember>(
    db
      .prepare(
        `SELECT id, workspace_id, user_id, role, access_scope, status
           FROM workspace_members
          WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(workspaceId, userId),
  );

  const overrides = await all<LoadedPermissionOverride>(
    db
      .prepare(
        `SELECT permission_key, effect
           FROM workspace_permission_overrides
          WHERE workspace_id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .bind(workspaceId, userId),
  );

  return { workspace, workspaceMember, workspaceOverrides: overrides };
}
