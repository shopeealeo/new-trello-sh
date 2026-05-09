// apps/worker/src/activity/activity-visibility-service.ts
//
// Turunan peran user → daftar `visibility_scope` activity log dan daftar
// kategori yang boleh dilihat. Tidak menyentuh D1 selain untuk melihat
// membership — worker caller biasanya sudah memegang flag ini.

import type {
  ActivityCategory,
  ActivityVisibilityScope,
  BoardRole,
  WorkspaceRole,
} from '@new-trello/shared';

export interface ActivityViewerContext {
  /** Apakah user punya akses audit (workspace.view_audit_log). */
  canViewAuditLog: boolean;
  /** Apakah user workspace owner/admin → boleh melihat permission/invitation. */
  isWorkspaceAdmin: boolean;
  /** Apakah user board admin/manager (untuk board scope). */
  isBoardAdmin: boolean;
  /** Apakah user external_client (limited view). */
  isExternalClient: boolean;
  /** Apakah user limited_guest (hanya board yang di-assign). */
  isLimitedGuest: boolean;
  /** Apakah user punya workspace membership active (sebagai default non-external). */
  hasWorkspaceMembership: boolean;
}

export function deriveActivityViewerContext(params: {
  workspaceRole: WorkspaceRole | null;
  boardRole: BoardRole | null;
  canViewAuditLog: boolean;
}): ActivityViewerContext {
  const { workspaceRole, boardRole, canViewAuditLog } = params;
  const isWorkspaceAdmin =
    workspaceRole === 'owner' || workspaceRole === 'admin';
  const isBoardAdmin =
    boardRole === 'board_admin' || boardRole === 'manager';
  const isLimitedGuest = workspaceRole === 'limited_guest';
  const isExternalClient = boardRole === 'external_client';
  return {
    canViewAuditLog,
    isWorkspaceAdmin,
    isBoardAdmin,
    isLimitedGuest,
    isExternalClient,
    hasWorkspaceMembership: workspaceRole !== null,
  };
}

/**
 * Daftar visibility_scope yang boleh dibaca user. Urutan tidak penting;
 * publisher query memakai `IN (...)`.
 */
export function allowedVisibilityScopes(
  ctx: ActivityViewerContext,
): ActivityVisibilityScope[] {
  const scopes: ActivityVisibilityScope[] = ['external_visible'];

  if (ctx.isExternalClient) {
    // external_client: hanya external_visible.
    return scopes;
  }

  // Non-external members: board_members boleh dibaca (papan yang punya akses).
  scopes.push('board_members');

  if (!ctx.isLimitedGuest && ctx.hasWorkspaceMembership) {
    scopes.push('workspace_members');
  }

  if (ctx.canViewAuditLog || ctx.isWorkspaceAdmin) {
    scopes.push('internal');
  }
  if (ctx.canViewAuditLog) {
    scopes.push('system_only');
  }
  return Array.from(new Set(scopes));
}

/**
 * Daftar kategori yang boleh ditampilkan ke user. Publisher memakai ini
 * sebagai tambahan filter pada query activity. Kategori sensitif
 * (backup/purge/security/system) dibatasi untuk user dengan audit.
 */
export function allowedCategories(
  ctx: ActivityViewerContext,
): ActivityCategory[] {
  const base: ActivityCategory[] = [
    'comments',
    'deletions',
    'edits',
    'structure_changes',
    'movement',
    'attachments',
  ];
  if (ctx.isExternalClient) {
    return base.filter((c) => c !== 'deletions' && c !== 'structure_changes');
  }
  const result = [...base];
  if (ctx.isWorkspaceAdmin || ctx.canViewAuditLog) {
    result.push('permissions', 'invitations');
  } else {
    // Anggota biasa tetap bisa melihat undangan papan yang mereka terima — namun
    // pembatasan per-entitas dibuat di filter SQL. Kita hanya memotong di sini
    // untuk kategori backup/purge/security.
    result.push('invitations');
  }
  if (ctx.canViewAuditLog) {
    result.push('backups', 'purges', 'system', 'security');
  }
  return result;
}

/**
 * Field JSON yang aman untuk user non-audit. Worker memakai ini untuk
 * menghilangkan `before_json`/`after_json` bila user tidak berhak melihat
 * perubahan mentah (mis. body komentar yang sudah dihapus).
 */
export function shouldExposeSnapshotJson(
  ctx: ActivityViewerContext,
  action: string,
  visibilityScope: ActivityVisibilityScope,
): boolean {
  if (ctx.canViewAuditLog) return true;
  if (visibilityScope === 'system_only' || visibilityScope === 'internal') return false;
  // Activity sensitive bahkan bagi non-audit:
  if (action.startsWith('board.permission.')) return false;
  if (action.startsWith('workspace.member.role_changed')) return false;
  if (action === 'comment.deleted') return false;
  return true;
}
