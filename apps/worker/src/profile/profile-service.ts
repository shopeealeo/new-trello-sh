// apps/worker/src/profile/profile-service.ts
//
// User self-update untuk display_name + photo_url. Photo_url hanya di-update
// lewat helper internal setelah upload ke ImgBB/ImageKit sukses. Semua
// perubahan tertulis di activity_logs dan memicu touch updated_at.

import type { D1Database } from '@cloudflare/workers-types';
import { batch, one } from '../db/d1.js';
import { Errors } from '../http/errors.js';
import { buildActivityLogInsert } from '../services/activity-log-service.js';
import { nowMillis } from '../utils/time.js';

export interface UserProfileRow {
  id: string;
  firebase_uid: string | null;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  provider: string;
  status: 'active' | 'suspended' | 'deleted';
  created_at: number;
  updated_at: number;
}

async function loadUser(db: D1Database, userId: string): Promise<UserProfileRow> {
  const row = await one<UserProfileRow>(
    db
      .prepare(
        `SELECT id, firebase_uid, email, display_name, photo_url,
                provider, status, created_at, updated_at
           FROM users WHERE id = ?`,
      )
      .bind(userId),
  );
  if (!row || row.status !== 'active') {
    throw Errors.forbidden('Akun Anda tidak tersedia.');
  }
  return row;
}

export interface UpdateOwnDisplayNameParams {
  db: D1Database;
  userId: string;
  newDisplayName: string;
}

export async function updateOwnDisplayName(
  params: UpdateOwnDisplayNameParams,
): Promise<UserProfileRow> {
  const before = await loadUser(params.db, params.userId);
  const now = nowMillis();
  const nextName = params.newDisplayName;
  if (nextName === (before.display_name ?? '')) {
    // No-op: return current state.
    return before;
  }

  await batch(params.db, [
    params.db
      .prepare(
        `UPDATE users
            SET display_name = ?,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(nextName, now, params.userId),
    buildActivityLogInsert(params.db, {
      workspace_id: null,
      board_id: null,
      entity_type: 'user',
      entity_id: params.userId,
      actor_id: params.userId,
      action_type: 'user.profile_updated',
      category: 'edits',
      summary: `${nextName} memperbarui nama profil.`,
      before_json: JSON.stringify({ display_name: before.display_name }),
      after_json: JSON.stringify({ display_name: nextName }),
      visibility_scope: 'system_only',
    }),
  ]);

  return loadUser(params.db, params.userId);
}

export interface UpdateOwnPhotoParams {
  db: D1Database;
  userId: string;
  newPhotoUrl: string | null;
}

export async function updateOwnPhotoUrl(
  params: UpdateOwnPhotoParams,
): Promise<UserProfileRow> {
  const before = await loadUser(params.db, params.userId);
  const now = nowMillis();
  if ((before.photo_url ?? null) === (params.newPhotoUrl ?? null)) {
    return before;
  }

  await batch(params.db, [
    params.db
      .prepare(
        `UPDATE users
            SET photo_url = ?,
                updated_at = ?
          WHERE id = ?`,
      )
      .bind(params.newPhotoUrl, now, params.userId),
    buildActivityLogInsert(params.db, {
      workspace_id: null,
      board_id: null,
      entity_type: 'user',
      entity_id: params.userId,
      actor_id: params.userId,
      action_type: 'user.avatar_updated',
      category: 'edits',
      summary: `${before.display_name ?? 'Pengguna'} memperbarui foto profil.`,
      before_json: JSON.stringify({ photo_url: before.photo_url }),
      after_json: JSON.stringify({ photo_url: params.newPhotoUrl }),
      visibility_scope: 'system_only',
    }),
  ]);

  return loadUser(params.db, params.userId);
}
