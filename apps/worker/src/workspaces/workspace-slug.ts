// apps/worker/src/workspaces/workspace-slug.ts

import type { D1Database } from '@cloudflare/workers-types';
import { one } from '../db/d1.js';

/** Turns a workspace name into a URL-safe slug. */
export function slugifyWorkspaceName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')     // strip diacritics
    .replace(/[^a-z0-9\s-]/g, '')        // safe chars only
    .replace(/\s+/g, '-')                // spaces -> hyphen
    .replace(/-+/g, '-')                 // collapse hyphens
    .replace(/^-|-$/g, '');              // trim edges
  return base.length === 0 ? 'ruang-kerja' : base.slice(0, 64);
}

/** If the slug collides with an active (not-deleted) workspace, append a
 *  short random suffix. Does at most 5 attempts before returning a suffix
 *  derived from a timestamp — collisions on D1 are extremely unlikely. */
export async function ensureUniqueWorkspaceSlug(
  db: D1Database,
  baseSlug: string,
): Promise<string> {
  const attempts = 5;
  for (let i = 0; i < attempts; i++) {
    const candidate = i === 0 ? baseSlug : `${baseSlug}-${randomSuffix()}`;
    const clash = await one<{ id: string }>(
      db
        .prepare('SELECT id FROM workspaces WHERE slug = ? AND deleted_at IS NULL')
        .bind(candidate),
    );
    if (!clash) return candidate;
  }
  return `${baseSlug}-${Date.now().toString(36)}`;
}

function randomSuffix(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6);
}
