// apps/worker/src/permissions/permission-errors.ts

import { ApiError } from '../http/errors.js';
import type { PermissionDecision } from './permission-types.js';

type ResourceScope =
  | 'workspace'
  | 'board'
  | 'card'
  | 'chat_room'
  | 'media'
  | 'generic';

const MESSAGES: Record<ResourceScope, string> = {
  workspace: 'Anda tidak memiliki izin untuk membuka ruang kerja ini.',
  board: 'Anda tidak memiliki izin untuk membuka papan ini.',
  card: 'Anda tidak memiliki izin untuk membuka kartu ini.',
  chat_room: 'Anda tidak memiliki izin untuk membuka ruang obrolan ini.',
  media: 'Anda tidak memiliki izin untuk mengakses lampiran ini.',
  generic: 'Anda tidak memiliki izin untuk melakukan tindakan ini.',
};

export function pickScopeFromPermission(key: string): ResourceScope {
  if (key.startsWith('workspace.')) return 'workspace';
  if (key.startsWith('board.')) return 'board';
  if (key.startsWith('chat.')) return 'chat_room';
  if (key.startsWith('media.') || key.startsWith('attachment.')) return 'media';
  if (key.startsWith('card.') || key.startsWith('list.')) return 'card';
  return 'generic';
}

export function permissionDeniedError(
  decision: PermissionDecision,
  opts: { includeDebug: boolean },
): ApiError {
  const scope = pickScopeFromPermission(decision.permission);
  const base = MESSAGES[scope];
  const details: Record<string, unknown> = {
    permission: decision.permission,
    reason: decision.reason,
  };
  if (opts.includeDebug && decision.debug) {
    details.debug = decision.debug;
  }
  return new ApiError(403, 'FORBIDDEN', base, details);
}
