// apps/worker/src/command/command-search-service.ts
//
// Pencarian global untuk Pusat Perintah. Memakai visibility services Tahap 5
// sebagai dasar: user hanya dapat mencari resource yang boleh dia akses. SQL
// selalu prepared + bound.

import type { D1Database } from '@cloudflare/workers-types';
import { all } from '../db/d1.js';
import {
  getVisibleBoards,
  getVisibleWorkspaces,
} from '../auth/visibility-service.js';
import type {
  CommandResultGroup,
  CommandResultItem,
  CommandSearchResponse,
} from './command-types.js';

function escapeLike(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function boardIconFor(visibility: string): string {
  if (visibility === 'private') return 'board-private';
  if (visibility === 'assigned_only') return 'board-assigned';
  return 'board';
}

export async function searchCommandCenter(params: {
  db: D1Database;
  userId: string;
  query: string;
  workspaceId: string | null;
  boardId: string | null;
  limit: number;
}): Promise<CommandSearchResponse> {
  const { db, userId, query, workspaceId, boardId, limit } = params;
  const normalized = query.trim();

  const [workspaces, boards] = await Promise.all([
    getVisibleWorkspaces(db, userId),
    getVisibleBoards(db, userId),
  ]);

  const accessibleWorkspaceIds = new Set(workspaces.map((w) => w.id));
  const accessibleBoardIds = new Set(boards.map((b) => b.id));

  if (accessibleWorkspaceIds.size === 0) {
    // User tanpa workspace/board aktif hanya melihat aksi cepat generik.
    return { groups: buildActionGroup([]) };
  }

  const like = normalized.length > 0 ? `%${escapeLike(normalized)}%` : null;
  const perGroupLimit = Math.max(1, Math.floor(limit));

  // --- Workspaces -----------------------------------------------------------
  const workspaceItems: CommandResultItem[] = workspaces
    .filter((w) => {
      if (!like) return true;
      return w.name.toLowerCase().includes(normalized.toLowerCase());
    })
    .slice(0, perGroupLimit)
    .map((w) => ({
      id: w.id,
      type: 'workspace',
      title: w.name,
      subtitle: `Ruang Kerja (${w.role})`,
      icon: 'workspace',
      deep_link_uri: `/app/workspaces/${w.id}`,
      metadata: { role: w.role, access_scope: w.access_scope },
    }));

  // --- Boards ---------------------------------------------------------------
  const boardCandidates = boards.filter((b) => {
    if (workspaceId && b.workspace_id !== workspaceId) return false;
    if (!like) return true;
    return b.name.toLowerCase().includes(normalized.toLowerCase());
  });
  const boardItems: CommandResultItem[] = boardCandidates
    .slice(0, perGroupLimit)
    .map((b) => ({
      id: b.id,
      type: 'board',
      title: b.name,
      subtitle:
        workspaces.find((w) => w.id === b.workspace_id)?.name ??
        'Ruang Kerja',
      icon: boardIconFor(b.visibility),
      deep_link_uri: `/app/workspaces/${b.workspace_id}/boards/${b.id}`,
      metadata: { visibility: b.visibility, board_role: b.board_role },
    }));

  // --- Lists / Cards (SQL dengan filter board yang bisa diakses) ----------
  const boardIdsArray = Array.from(accessibleBoardIds);
  const boardScopedIds = boardId
    ? boardIdsArray.filter((id) => id === boardId)
    : boardIdsArray;

  let listItems: CommandResultItem[] = [];
  let cardItems: CommandResultItem[] = [];

  if (boardScopedIds.length > 0 && like) {
    const placeholders = boardScopedIds.map(() => '?').join(',');
    const listRows = await all<{
      id: string; board_id: string; workspace_id: string; name: string;
      archived_at: number | null;
    }>(
      db
        .prepare(
          `SELECT id, board_id, workspace_id, name, archived_at
             FROM lists
            WHERE deleted_at IS NULL
              AND board_id IN (${placeholders})
              AND name LIKE ? ESCAPE '\\'
            ORDER BY updated_at DESC
            LIMIT ?`,
        )
        .bind(...boardScopedIds, like, perGroupLimit),
    );
    listItems = listRows.map((l) => ({
      id: l.id,
      type: 'list',
      title: l.name,
      subtitle:
        boards.find((b) => b.id === l.board_id)?.name ?? 'Papan',
      icon: 'list',
      deep_link_uri: `/app/workspaces/${l.workspace_id}/boards/${l.board_id}`,
      metadata: { board_id: l.board_id, archived: l.archived_at !== null },
    }));

    const cardRows = await all<{
      id: string; list_id: string; board_id: string; workspace_id: string;
      title: string; status: string; archived_at: number | null;
    }>(
      db
        .prepare(
          `SELECT id, list_id, board_id, workspace_id, title, status, archived_at
             FROM cards
            WHERE deleted_at IS NULL
              AND board_id IN (${placeholders})
              AND title LIKE ? ESCAPE '\\'
            ORDER BY updated_at DESC
            LIMIT ?`,
        )
        .bind(...boardScopedIds, like, perGroupLimit),
    );
    cardItems = cardRows.map((card) => ({
      id: card.id,
      type: 'card',
      title: card.title,
      subtitle:
        boards.find((b) => b.id === card.board_id)?.name ?? 'Papan',
      icon: 'card',
      deep_link_uri: `/app/workspaces/${card.workspace_id}/boards/${card.board_id}?card=${card.id}`,
      metadata: {
        board_id: card.board_id,
        list_id: card.list_id,
        status: card.status,
        archived: card.archived_at !== null,
      },
    }));
  }

  // --- Members --------------------------------------------------------------
  let memberItems: CommandResultItem[] = [];
  if (like && accessibleWorkspaceIds.size > 0) {
    const workspaceIdsArray = Array.from(accessibleWorkspaceIds);
    const wsPlaceholders = workspaceIdsArray.map(() => '?').join(',');
    const memberRows = await all<{
      user_id: string; display_name: string | null; email: string;
      photo_url: string | null; workspace_id: string;
    }>(
      db
        .prepare(
          `SELECT DISTINCT u.id AS user_id,
                  u.display_name, u.email, u.photo_url,
                  wm.workspace_id
             FROM workspace_members wm
             INNER JOIN users u ON u.id = wm.user_id
            WHERE wm.status = 'active'
              AND wm.workspace_id IN (${wsPlaceholders})
              AND (u.email LIKE ? ESCAPE '\\' OR u.display_name LIKE ? ESCAPE '\\')
            ORDER BY u.display_name COLLATE NOCASE
            LIMIT ?`,
        )
        .bind(...workspaceIdsArray, like, like, perGroupLimit),
    );
    memberItems = memberRows.map((m) => ({
      id: m.user_id,
      type: 'member',
      title: m.display_name ?? m.email,
      subtitle: m.email,
      icon: 'member',
      deep_link_uri: `/app/workspaces/${m.workspace_id}`,
      metadata: { photo_url: m.photo_url, workspace_id: m.workspace_id },
    }));
  }

  const groups: CommandResultGroup[] = [];
  if (workspaceItems.length > 0) {
    groups.push({ type: 'workspace', label: 'Ruang Kerja', items: workspaceItems });
  }
  if (boardItems.length > 0) {
    groups.push({ type: 'board', label: 'Papan', items: boardItems });
  }
  if (listItems.length > 0) {
    groups.push({ type: 'list', label: 'Daftar', items: listItems });
  }
  if (cardItems.length > 0) {
    groups.push({ type: 'card', label: 'Kartu', items: cardItems });
  }
  if (memberItems.length > 0) {
    groups.push({ type: 'member', label: 'Anggota', items: memberItems });
  }

  groups.push(...buildActionGroup(workspaces.slice(0, 1)));

  return { groups };
}

function buildActionGroup(
  workspaces: { id: string; name: string }[],
): CommandResultGroup[] {
  const actions: CommandResultItem[] = [
    {
      id: 'open-home',
      type: 'action',
      title: 'Buka Beranda',
      subtitle: null,
      icon: 'home',
      deep_link_uri: '/app',
      metadata: { action_key: 'open_home' },
    },
  ];
  const ws = workspaces[0];
  if (ws) {
    actions.push({
      id: `open-workspace-${ws.id}`,
      type: 'action',
      title: 'Buka Ruang Kerja Aktif',
      subtitle: ws.name,
      icon: 'workspace',
      deep_link_uri: `/app/workspaces/${ws.id}`,
      metadata: { action_key: 'open_workspace', workspace_id: ws.id },
    });
  }
  return [{ type: 'action', label: 'Aksi Cepat', items: actions }];
}
