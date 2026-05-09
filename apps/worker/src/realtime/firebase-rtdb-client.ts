// apps/worker/src/realtime/firebase-rtdb-client.ts
//
// Client REST minimal untuk Firebase Realtime Database. Tahap 12 hanya butuh
// PUT ke `/events/workspaces/{ws}/{event_id}.json` dan
// `/events/boards/{board_id}/{event_id}.json`. PUT memakai event_id sebagai
// key agar idempotent pada retry.

import type { RealtimeEventEnvelope } from '@new-trello/shared';
import type { Env } from '../env.js';
import { Errors } from '../http/errors.js';
import { getFirebaseAccessToken } from './firebase-service-account.js';

export interface RtdbWriteResult {
  status: number;
  paths: string[];
  bytesSent: number;
}

export interface RtdbWriteDeps {
  /** Override fetch untuk pengujian. */
  fetchImpl?: typeof fetch;
  /** Override untuk pengambilan access token (dipakai saat unit test). */
  tokenProvider?: (env: Env) => Promise<{ accessToken: string; expiresAtMillis: number }>;
}

function assertDatabaseUrl(env: Env): string {
  const url = env.FIREBASE_DATABASE_URL;
  if (!url || url === 'REPLACE_ME') {
    throw Errors.internal('FIREBASE_DATABASE_URL belum dikonfigurasi.');
  }
  // Firebase RTDB URL biasanya berakhir tanpa "/"; kita normalisasi.
  return url.replace(/\/$/, '');
}

/** Bangun daftar path RTDB untuk envelope (board + workspace fanout). */
export function buildRtdbPaths(envelope: RealtimeEventEnvelope): string[] {
  const { workspace_id, board_id, event_id } = envelope;
  const paths: string[] = [];
  if (workspace_id && workspace_id.length > 0) {
    paths.push(`/events/workspaces/${workspace_id}/${event_id}`);
  }
  if (board_id && board_id.length > 0) {
    paths.push(`/events/boards/${board_id}/${event_id}`);
  }
  return paths;
}

/** Tulis envelope ke seluruh path RTDB terkait. Idempotent karena event_id
 *  dipakai sebagai key (PUT menimpa data identik). */
export async function publishEnvelope(
  env: Env,
  envelope: RealtimeEventEnvelope,
  deps: RtdbWriteDeps = {},
): Promise<RtdbWriteResult> {
  const baseUrl = assertDatabaseUrl(env);
  const paths = buildRtdbPaths(envelope);
  if (paths.length === 0) {
    // Envelope tanpa workspace & board: publisher akan menandai skipped.
    return { status: 204, paths: [], bytesSent: 0 };
  }
  const tokenFn = deps.tokenProvider ?? getFirebaseAccessToken;
  const token = await tokenFn(env);
  const body = JSON.stringify(envelope);

  const fetchImpl = deps.fetchImpl ?? fetch;
  let lastStatus = 0;
  for (const path of paths) {
    const url = `${baseUrl}${path}.json`;
    const res = await fetchImpl(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token.accessToken}`,
      },
      body,
    });
    lastStatus = res.status;
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw Errors.internal(
        `firebase.rtdb.put_failed: ${path} HTTP ${res.status}${
          detail ? ` — ${detail.slice(0, 256)}` : ''
        }`,
      );
    }
  }
  return { status: lastStatus, paths, bytesSent: body.length };
}
