// apps/worker/src/activity/activity-context.ts
//
// Loader kecil yang mengambil role workspace + role board user lalu memutar
// `ActivityViewerContext`. Dipakai oleh routes Activity.

import type { D1Database } from '@cloudflare/workers-types';
import type { BoardRole, WorkspaceRole } from '@new-trello/shared';
import { one } from '../db/d1.js';
import { hasPermission } from '../permissions/permission-service.js';
import type { PermissionSubject } from '../permissions/permission-types.js';
import {
  deriveActivityViewerContext,
  type ActivityViewerContext,
} from './activity-visibility-service.js';

export async function buildViewerContextForWorkspace(params: {
  db: D1Database;
  subject: PermissionSubject;
  workspaceId: string;
}): Promise<ActivityViewerContext> {
  const { db, subject, workspaceId } = params;
  const row = await one<{ role: WorkspaceRole }>(
    db
      .prepare(
        `SELECT role FROM workspace_members
           WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(workspaceId, subject.user_id),
  );
  const workspaceRole = row?.role ?? null;
  const auditDecision = await hasPermission({
    db,
    subject,
    permission: 'workspace.view_audit_log',
    context: { workspace_id: workspaceId },
  });
  return deriveActivityViewerContext({
    workspaceRole,
    boardRole: null,
    canViewAuditLog: auditDecision.allowed === true,
  });
}

export async function buildViewerContextForBoard(params: {
  db: D1Database;
  subject: PermissionSubject;
  boardId: string;
}): Promise<{ ctx: ActivityViewerContext; workspace_id: string | null }> {
  const { db, subject, boardId } = params;
  const board = await one<{ workspace_id: string }>(
    db
      .prepare(
        `SELECT workspace_id FROM boards WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(boardId),
  );
  const workspace_id = board?.workspace_id ?? null;

  const workspaceRow = workspace_id
    ? await one<{ role: WorkspaceRole }>(
        db
          .prepare(
            `SELECT role FROM workspace_members
               WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
          )
          .bind(workspace_id, subject.user_id),
      )
    : null;

  const boardRow = await one<{ role: BoardRole }>(
    db
      .prepare(
        `SELECT role FROM board_members
           WHERE board_id = ? AND user_id = ? AND status = 'active'`,
      )
      .bind(boardId, subject.user_id),
  );

  const auditDecision = workspace_id
    ? await hasPermission({
        db,
        subject,
        permission: 'workspace.view_audit_log',
        context: { workspace_id },
      })
    : null;

  const ctx = deriveActivityViewerContext({
    workspaceRole: workspaceRow?.role ?? null,
    boardRole: boardRow?.role ?? null,
    canViewAuditLog: auditDecision?.allowed === true,
  });
  return { ctx, workspace_id };
}
