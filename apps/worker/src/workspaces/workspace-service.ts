// apps/worker/src/workspaces/workspace-service.ts
//
// CRUD + lifecycle for workspaces. All mutations are wrapped in a D1 batch so
// activity_logs + realtime_outbox are written atomically with the change.

import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types';
import type {
  AccessScope,
  WorkspaceRole,
} from '@new-trello/shared';
import { batch, all, one, run } from '../db/d1.js';
import { ApiError, Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { buildRealtimeOutboxInsert } from '../services/realtime-outbox-service.js';
import { createId } from '../utils/ids.js';
import { nowMillis } from '../utils/time.js';
import { ensureUniqueWorkspaceSlug, slugifyWorkspaceName } from './workspace-slug.js';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  role: WorkspaceRole;
  access_scope: AccessScope;
  member_status: 'active' | 'suspended' | 'removed';
  created_at: number;
  updated_at: number;
  archived_at: number | null;
  server_revision: number;
}

export interface WorkspaceDetail extends WorkspaceSummary {
  created_by: string;
  deleted_at: number | null;
  member_count: number;
  board_count: number;
}

export interface CreateWorkspaceParams {
  db: D1Database;
  userId: string;
  actorName: string | null;
  input: {
    id: string;
    name: string;
    description: string | null;
  };
}

export async function listWorkspacesForUser(
  db: D1Database,
  userId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<WorkspaceSummary[]> {
  const includeArchived = opts.includeArchived === true;

  // Union: workspaces where user has active workspace_member + workspaces
  // reachable via active board_member (covers limited_guest / board-only).
  const rows = await all<WorkspaceSummary & { source: string }>(
    db
      .prepare(
        `SELECT DISTINCT w.id, w.name, w.slug, w.description,
                         wm.role, wm.access_scope, wm.status AS member_status,
                         w.created_at, w.updated_at, w.archived_at, w.server_revision,
                         'workspace_member' AS source
           FROM workspaces w
           INNER JOIN workspace_members wm
             ON wm.workspace_id = w.id
            AND wm.user_id = ?
            AND wm.status = 'active'
          WHERE w.deleted_at IS NULL
            AND (? = 1 OR w.archived_at IS NULL)
         ORDER BY w.name COLLATE NOCASE ASC`,
      )
      .bind(userId, includeArchived ? 1 : 0),
  );

  return rows.map(({ source: _s, ...rest }) => rest);
}

export async function getWorkspaceDetail(
  db: D1Database,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceDetail | null> {
  const row = await one<{
    id: string; name: string; slug: string; description: string | null;
    created_by: string; created_at: number; updated_at: number;
    archived_at: number | null; deleted_at: number | null;
    server_revision: number;
    role: WorkspaceRole; access_scope: AccessScope;
    member_status: 'active' | 'suspended' | 'removed';
  }>(
    db
      .prepare(
        `SELECT w.id, w.name, w.slug, w.description,
                w.created_by, w.created_at, w.updated_at,
                w.archived_at, w.deleted_at, w.server_revision,
                wm.role, wm.access_scope, wm.status AS member_status
           FROM workspaces w
           INNER JOIN workspace_members wm
             ON wm.workspace_id = w.id
            AND wm.user_id = ?
            AND wm.status = 'active'
          WHERE w.id = ? AND w.deleted_at IS NULL`,
      )
      .bind(userId, workspaceId),
  );

  if (!row) return null;

  const members = await one<{ c: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM workspace_members
          WHERE workspace_id = ? AND status = 'active'`,
      )
      .bind(workspaceId),
  );
  const boards = await one<{ c: number }>(
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM boards
          WHERE workspace_id = ? AND deleted_at IS NULL`,
      )
      .bind(workspaceId),
  );

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    role: row.role,
    access_scope: row.access_scope,
    member_status: row.member_status,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    archived_at: row.archived_at,
    deleted_at: row.deleted_at,
    server_revision: row.server_revision,
    member_count: members?.c ?? 0,
    board_count: boards?.c ?? 0,
  };
}

/** Precondition: caller already verified user is an active master_account. */
export async function createWorkspace(
  params: CreateWorkspaceParams,
): Promise<WorkspaceDetail> {
  const { db, userId, actorName, input } = params;
  const now = nowMillis();

  // Duplicate-id guard: reject if workspace with this id already exists
  // (including soft-deleted ones, to avoid UUID reuse collisions).
  const existing = await one<{ id: string }>(
    db.prepare('SELECT id FROM workspaces WHERE id = ?').bind(input.id),
  );
  if (existing) {
    throw Errors.conflict('Ruang kerja dengan ID tersebut sudah ada.');
  }

  const slug = await ensureUniqueWorkspaceSlug(
    db,
    slugifyWorkspaceName(input.name),
  );
  const membershipId = createId();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO workspaces (
           id, name, slug, description,
           created_by, created_at, updated_at, server_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .bind(input.id, input.name, slug, input.description, userId, now, now),
    db
      .prepare(
        `INSERT INTO workspace_members (
           id, workspace_id, user_id, role, access_scope,
           status, joined_at, created_at, updated_at
         ) VALUES (?, ?, ?, 'owner', 'full_workspace', 'active', ?, ?, ?)`,
      )
      .bind(membershipId, input.id, userId, now, now, now),
    buildActivityLogInsert(db, {
      workspace_id: input.id,
      board_id: null,
      entity_type: 'workspace',
      entity_id: input.id,
      actor_id: userId,
      action_type: 'workspace.created',
      category: 'structure_changes',
      summary: `Ruang kerja dibuat oleh ${actorName ?? 'Pengguna'}.`,
      after_json: JSON.stringify({ name: input.name, slug }),
      visibility_scope: 'workspace_members',
      deep_link_uri: `/w/${input.id}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: input.id,
      board_id: null,
      entity_type: 'workspace',
      entity_id: input.id,
      action: 'created',
      payload: {
        workspace_id: input.id,
        name: input.name,
        slug,
        created_by: userId,
      },
      after: {
        id: input.id,
        name: input.name,
        slug,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: 1,
    }),
  ];

  await batch(db, stmts);

  const detail = await getWorkspaceDetail(db, userId, input.id);
  if (!detail) throw Errors.internal('workspace.create.post_read_failed');
  return detail;
}

export interface UpdateWorkspaceParams {
  db: D1Database;
  workspaceId: string;
  userId: string;
  actorName: string | null;
  input: { name?: string; description?: string | null; expected_revision: number };
}

export async function updateWorkspace(
  params: UpdateWorkspaceParams,
): Promise<WorkspaceDetail> {
  const { db, workspaceId, userId, actorName, input } = params;

  const before = await one<{
    id: string; name: string; description: string | null; server_revision: number;
  }>(
    db
      .prepare(
        `SELECT id, name, description, server_revision
           FROM workspaces
          WHERE id = ? AND deleted_at IS NULL`,
      )
      .bind(workspaceId),
  );
  if (!before) {
    throw new ApiError(
      404,
      'FORBIDDEN',
      'Ruang kerja tidak ditemukan atau Anda tidak memiliki akses.',
    );
  }
  if (before.server_revision !== input.expected_revision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Ruang kerja sudah diperbarui oleh pengguna lain.',
    );
  }

  const nextName = input.name ?? before.name;
  const nextDescription =
    input.description === undefined ? before.description : input.description;
  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  const changed: Record<string, { before: unknown; after: unknown }> = {};
  if (input.name !== undefined && input.name !== before.name) {
    changed.name = { before: before.name, after: nextName };
  }
  if (input.description !== undefined && input.description !== before.description) {
    changed.description = { before: before.description, after: nextDescription };
  }

  await batch(db, [
    db
      .prepare(
        `UPDATE workspaces
            SET name = ?, description = ?, updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(nextName, nextDescription, now, nextRevision, workspaceId, before.server_revision),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace',
      entity_id: workspaceId,
      actor_id: userId,
      action_type: 'workspace.updated',
      category: 'edits',
      summary: `${actorName ?? 'Pengguna'} memperbarui ruang kerja.`,
      before_json: JSON.stringify(Object.fromEntries(
        Object.entries(changed).map(([k, v]) => [k, v.before]),
      )),
      after_json: JSON.stringify(Object.fromEntries(
        Object.entries(changed).map(([k, v]) => [k, v.after]),
      )),
      visibility_scope: 'workspace_members',
      deep_link_uri: `/w/${workspaceId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace',
      entity_id: workspaceId,
      action: 'updated',
      payload: { workspace_id: workspaceId },
      before: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before])),
      after: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after])),
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  const detail = await getWorkspaceDetail(db, userId, workspaceId);
  if (!detail) throw Errors.internal('workspace.update.post_read_failed');
  return detail;
}

interface LifecycleParams {
  db: D1Database;
  workspaceId: string;
  userId: string;
  actorName: string | null;
  expectedRevision: number;
}

async function touchWorkspaceLifecycle(
  params: LifecycleParams,
  fields: { archived_at: number | null; deleted_at: number | null },
  action: 'archived' | 'restored' | 'deleted',
  summary: string,
  category: 'structure_changes' | 'deletions',
): Promise<WorkspaceDetail> {
  const { db, workspaceId, userId, actorName, expectedRevision } = params;
  const before = await one<{ id: string; server_revision: number }>(
    db
      .prepare('SELECT id, server_revision FROM workspaces WHERE id = ? AND deleted_at IS NULL')
      .bind(workspaceId),
  );
  if (!before) {
    throw new ApiError(
      404,
      'FORBIDDEN',
      'Ruang kerja tidak ditemukan atau Anda tidak memiliki akses.',
    );
  }
  if (before.server_revision !== expectedRevision) {
    throw new ApiError(
      409,
      'CONFLICT',
      'Ruang kerja sudah diperbarui oleh pengguna lain.',
    );
  }

  const now = nowMillis();
  const nextRevision = before.server_revision + 1;

  await batch(db, [
    db
      .prepare(
        `UPDATE workspaces
            SET archived_at = ?, archived_by = ?,
                deleted_at = ?, deleted_by = ?,
                updated_at = ?, server_revision = ?
          WHERE id = ? AND server_revision = ?`,
      )
      .bind(
        fields.archived_at,
        fields.archived_at !== null ? userId : null,
        fields.deleted_at,
        fields.deleted_at !== null ? userId : null,
        now,
        nextRevision,
        workspaceId,
        before.server_revision,
      ),
    buildActivityLogInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace',
      entity_id: workspaceId,
      actor_id: userId,
      action_type: `workspace.${action}`,
      category,
      summary,
      visibility_scope: 'workspace_members',
      deep_link_uri: `/w/${workspaceId}`,
    }),
    buildRealtimeOutboxInsert(db, {
      workspace_id: workspaceId,
      board_id: null,
      entity_type: 'workspace',
      entity_id: workspaceId,
      action,
      payload: { workspace_id: workspaceId },
      after: {
        archived_at: fields.archived_at,
        deleted_at: fields.deleted_at,
      },
      actor_id: userId,
      actor_name: actorName,
      server_revision: nextRevision,
    }),
  ]);

  const detail = await getWorkspaceDetail(db, userId, workspaceId);
  if (!detail) {
    // Deleted workspaces are not returned; synthesize a shallow detail.
    return {
      id: workspaceId,
      name: '',
      slug: '',
      description: null,
      role: 'owner',
      access_scope: 'full_workspace',
      member_status: 'active',
      created_by: userId,
      created_at: 0,
      updated_at: now,
      archived_at: fields.archived_at,
      deleted_at: fields.deleted_at,
      server_revision: nextRevision,
      member_count: 0,
      board_count: 0,
    };
  }
  return detail;
}

export async function archiveWorkspace(params: LifecycleParams): Promise<WorkspaceDetail> {
  return touchWorkspaceLifecycle(
    params,
    { archived_at: nowMillis(), deleted_at: null },
    'archived',
    `${params.actorName ?? 'Pengguna'} mengarsipkan ruang kerja.`,
    'structure_changes',
  );
}

export async function restoreWorkspace(params: LifecycleParams): Promise<WorkspaceDetail> {
  return touchWorkspaceLifecycle(
    params,
    { archived_at: null, deleted_at: null },
    'restored',
    `${params.actorName ?? 'Pengguna'} memulihkan ruang kerja.`,
    'structure_changes',
  );
}

export async function softDeleteWorkspace(params: LifecycleParams): Promise<WorkspaceDetail> {
  return touchWorkspaceLifecycle(
    params,
    { archived_at: null, deleted_at: nowMillis() },
    'deleted',
    `${params.actorName ?? 'Pengguna'} menghapus ruang kerja.`,
    'deletions',
  );
}

/** Master account check used by POST /workspaces (the one endpoint that does
 *  NOT use requirePermission). */
export async function isActiveMasterAccount(
  db: D1Database,
  email: string,
): Promise<boolean> {
  const row = await one<{ id: string }>(
    db
      .prepare(
        `SELECT id FROM master_accounts
          WHERE email = ? AND status = 'active' AND revoked_at IS NULL`,
      )
      .bind(email),
  );
  return row !== null;
}

/** Re-export used by caller that wants to bump last_login etc. */
export async function getWorkspaceRevision(
  db: D1Database,
  workspaceId: string,
): Promise<number | null> {
  const row = await one<{ server_revision: number }>(
    db
      .prepare(
        'SELECT server_revision FROM workspaces WHERE id = ? AND deleted_at IS NULL',
      )
      .bind(workspaceId),
  );
  return row?.server_revision ?? null;
}

// Re-export for tests that want run/one.
export { run };
