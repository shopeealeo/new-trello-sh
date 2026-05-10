// apps/worker/src/realtime/realtime-access-index-service.ts
//
// Sinkronisasi index `/access/workspaces/{ws}/{uid}: true` dan
// `/access/boards/{board}/{uid}: true` di Firebase RTDB berdasarkan
// membership D1. RTDB rules produksi memakai index ini untuk gate read
// /events.
//
// Worker memanggil fungsi ini via `POST /internal/realtime/sync-access-index`
// atau dari handler mutation membership (Tahap 16+ operasional). Untuk
// Tahap 16 kami menyediakan fondasi: builder yang berdasarkan D1 dan writer
// REST RTDB. Reconciliation massal akan dijadwalkan di runbook operasional.

import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from '../env.js';
import { all } from '../db/d1.js';
import { getFirebaseAccessToken } from './firebase-service-account.js';

export interface WorkspaceAccessRow {
  workspace_id: string;
  firebase_uid: string;
}

export interface BoardAccessRow {
  board_id: string;
  firebase_uid: string;
}

/** Bangun index workspace untuk semua member aktif. */
export async function buildWorkspaceAccessIndex(
  db: D1Database,
): Promise<WorkspaceAccessRow[]> {
  return all<WorkspaceAccessRow>(
    db.prepare(
      `SELECT wm.workspace_id AS workspace_id,
              u.firebase_uid   AS firebase_uid
         FROM workspace_members wm
         INNER JOIN users u ON u.id = wm.user_id
        WHERE wm.status = 'active'
          AND u.status = 'active'
          AND u.firebase_uid IS NOT NULL`,
    ),
  );
}

/** Bangun index board berdasarkan aturan visibility:
 *  - board_member aktif → akses ke board itu.
 *  - workspace_member aktif dengan access_scope='full_workspace' dan board
 *    tidak private → akses ke semua board di workspace. */
export async function buildBoardAccessIndex(
  db: D1Database,
): Promise<BoardAccessRow[]> {
  const direct = await all<BoardAccessRow>(
    db.prepare(
      `SELECT bm.board_id AS board_id,
              u.firebase_uid AS firebase_uid
         FROM board_members bm
         INNER JOIN users u ON u.id = bm.user_id
        WHERE bm.status = 'active'
          AND u.status = 'active'
          AND u.firebase_uid IS NOT NULL`,
    ),
  );
  const full = await all<BoardAccessRow>(
    db.prepare(
      `SELECT b.id AS board_id,
              u.firebase_uid AS firebase_uid
         FROM boards b
         INNER JOIN workspace_members wm
                 ON wm.workspace_id = b.workspace_id
         INNER JOIN users u ON u.id = wm.user_id
        WHERE b.deleted_at IS NULL
          AND wm.status = 'active'
          AND wm.access_scope = 'full_workspace'
          AND b.visibility <> 'private'
          AND u.status = 'active'
          AND u.firebase_uid IS NOT NULL`,
    ),
  );
  const seen = new Set<string>();
  const merged: BoardAccessRow[] = [];
  for (const row of [...direct, ...full]) {
    const key = `${row.board_id}:${row.firebase_uid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }
  return merged;
}

export interface WriteAccessIndexDeps {
  fetchImpl?: typeof fetch;
  tokenProvider?: (env: Env) => Promise<{ accessToken: string; expiresAtMillis: number }>;
}

export interface SyncAccessIndexResult {
  workspaces: number;
  boards: number;
}

/** Terapkan index penuh ke RTDB. Memakai REST PATCH per `workspace_id` dan
 *  `board_id` agar operasi idempotent. */
export async function syncRealtimeAccessIndex(
  env: Env,
  deps: WriteAccessIndexDeps = {},
): Promise<SyncAccessIndexResult> {
  const baseUrl = resolveDatabaseUrl(env);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const tokenFn = deps.tokenProvider ?? getFirebaseAccessToken;
  const token = await tokenFn(env);

  const workspaceRows = await buildWorkspaceAccessIndex(env.DB);
  const boardRows = await buildBoardAccessIndex(env.DB);

  // Group per workspace / board → { uid: true }.
  const perWorkspace = new Map<string, Record<string, boolean>>();
  for (const row of workspaceRows) {
    const bucket = perWorkspace.get(row.workspace_id) ?? {};
    bucket[row.firebase_uid] = true;
    perWorkspace.set(row.workspace_id, bucket);
  }
  const perBoard = new Map<string, Record<string, boolean>>();
  for (const row of boardRows) {
    const bucket = perBoard.get(row.board_id) ?? {};
    bucket[row.firebase_uid] = true;
    perBoard.set(row.board_id, bucket);
  }

  for (const [workspaceId, uidsMap] of perWorkspace) {
    await putIndex(
      fetchImpl,
      `${baseUrl}/access/workspaces/${workspaceId}.json`,
      uidsMap,
      token.accessToken,
    );
  }
  for (const [boardId, uidsMap] of perBoard) {
    await putIndex(
      fetchImpl,
      `${baseUrl}/access/boards/${boardId}.json`,
      uidsMap,
      token.accessToken,
    );
  }
  return {
    workspaces: perWorkspace.size,
    boards: perBoard.size,
  };
}

function resolveDatabaseUrl(env: Env): string {
  const url = env.FIREBASE_DATABASE_URL;
  if (!url || url === 'REPLACE_ME') {
    throw new Error('FIREBASE_DATABASE_URL belum dikonfigurasi.');
  }
  return url.replace(/\/$/, '');
}

async function putIndex(
  fetchImpl: typeof fetch,
  url: string,
  body: Record<string, boolean>,
  accessToken: string,
): Promise<void> {
  const res = await fetchImpl(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `rtdb.access.put_failed ${url} HTTP ${res.status} ${detail.slice(0, 256)}`,
    );
  }
}
