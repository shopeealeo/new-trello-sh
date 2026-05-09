// packages/shared/src/validators/command.ts

import { ValidationError } from './common.js';

export interface CommandSearchQueryInput {
  q: string;
  workspace_id: string | null;
  board_id: string | null;
  limit: number;
}

export function validateCommandSearchQuery(
  raw: Record<string, string | undefined>,
): CommandSearchQueryInput {
  const q = (raw.q ?? '').trim();
  if (q.length > 120) {
    throw new ValidationError(
      'Kata kunci Pusat Perintah terlalu panjang.',
      'q',
    );
  }

  let workspace_id: string | null = null;
  if (raw.workspace_id) {
    if (raw.workspace_id.length < 8 || raw.workspace_id.length > 64) {
      throw new ValidationError('workspace_id tidak valid.', 'workspace_id');
    }
    workspace_id = raw.workspace_id;
  }

  let board_id: string | null = null;
  if (raw.board_id) {
    if (raw.board_id.length < 8 || raw.board_id.length > 64) {
      throw new ValidationError('board_id tidak valid.', 'board_id');
    }
    board_id = raw.board_id;
  }

  const limitRaw = Number.parseInt(raw.limit ?? '20', 10);
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 20, 1), 50);

  return { q, workspace_id, board_id, limit };
}
