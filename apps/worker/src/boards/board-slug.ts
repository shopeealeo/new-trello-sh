// apps/worker/src/boards/board-slug.ts

import type { D1Database } from '@cloudflare/workers-types';
import { one } from '../db/d1.js';

export function slugifyBoardName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base.length === 0 ? 'papan' : base.slice(0, 64);
}

export async function ensureUniqueBoardSlug(
  db: D1Database,
  workspaceId: string,
  baseSlug: string,
): Promise<string> {
  const attempts = 5;
  for (let i = 0; i < attempts; i++) {
    const candidate = i === 0 ? baseSlug : `${baseSlug}-${randomSuffix()}`;
    const clash = await one<{ id: string }>(
      db
        .prepare(
          `SELECT id FROM boards
            WHERE workspace_id = ? AND slug = ? AND deleted_at IS NULL`,
        )
        .bind(workspaceId, candidate),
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
