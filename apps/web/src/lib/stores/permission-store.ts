// apps/web/src/lib/stores/permission-store.ts
//
// Cache hasil GET /permissions/effective per konteks sehingga tombol UI bisa
// di-evaluasi tanpa round-trip ekstra. Backend tetap sumber keamanan final.

import { derived, get, writable, type Readable } from 'svelte/store';
import {
  getEffectivePermissions,
  type EffectivePermissionsResponse,
} from '../api/permission-api.js';
import { ApiClientError } from '../api/errors.js';
import { translateApiErrorCode } from '../i18n/errors.js';

export interface PermissionContext {
  workspaceId?: string;
  boardId?: string;
  cardId?: string;
  chatRoomId?: string;
}

export interface PermissionSnapshot {
  permissions: Record<string, boolean>;
  is_master_account: boolean;
  user_id: string;
  loading: boolean;
  error: string | null;
  loadedAt: number | null;
}

type ContextKey = string;

function keyOf(ctx: PermissionContext): ContextKey {
  return `${ctx.workspaceId ?? '-'}|${ctx.boardId ?? '-'}|${ctx.cardId ?? '-'}|${ctx.chatRoomId ?? '-'}`;
}

interface InternalState {
  entries: Record<ContextKey, PermissionSnapshot>;
}

function makeEmpty(): PermissionSnapshot {
  return {
    permissions: {},
    is_master_account: false,
    user_id: '',
    loading: false,
    error: null,
    loadedAt: null,
  };
}

const inner = writable<InternalState>({ entries: {} });
const inflight = new Map<ContextKey, Promise<EffectivePermissionsResponse | null>>();

async function runLoad(
  ctx: PermissionContext,
): Promise<EffectivePermissionsResponse | null> {
  const key = keyOf(ctx);
  inner.update((s) => ({
    entries: {
      ...s.entries,
      [key]: {
        ...(s.entries[key] ?? makeEmpty()),
        loading: true,
        error: null,
      },
    },
  }));
  try {
    const result = await getEffectivePermissions(ctx);
    inner.update((s) => ({
      entries: {
        ...s.entries,
        [key]: {
          permissions: result.permissions,
          is_master_account: result.is_master_account,
          user_id: result.user_id,
          loading: false,
          error: null,
          loadedAt: Date.now(),
        },
      },
    }));
    return result;
  } catch (err) {
    const message =
      err instanceof ApiClientError
        ? err.friendlyMessage
        : translateApiErrorCode('UNKNOWN');
    inner.update((s) => ({
      entries: {
        ...s.entries,
        [key]: {
          ...(s.entries[key] ?? makeEmpty()),
          loading: false,
          error: message,
        },
      },
    }));
    return null;
  }
}

export const permissionStore = {
  subscribe: inner.subscribe,

  getSnapshot(ctx: PermissionContext): PermissionSnapshot {
    const state = get(inner);
    return state.entries[keyOf(ctx)] ?? makeEmpty();
  },

  async load(ctx: PermissionContext, options: { force?: boolean } = {}): Promise<void> {
    const key = keyOf(ctx);
    const existing = get(inner).entries[key];
    if (!options.force && existing && existing.loadedAt !== null) {
      return;
    }
    if (inflight.has(key)) {
      await inflight.get(key);
      return;
    }
    const promise = runLoad(ctx).finally(() => inflight.delete(key));
    inflight.set(key, promise);
    await promise;
  },

  can(ctx: PermissionContext, permissionKey: string): boolean {
    const snap = this.getSnapshot(ctx);
    if (snap.is_master_account && permissionKey === 'workspace.create_board') {
      // Master hak ini dijaga backend; tapi kita tetap mengikuti map.
    }
    return snap.permissions[permissionKey] === true;
  },

  reset(): void {
    inner.set({ entries: {} });
    inflight.clear();
  },
};

/** Helper derived store yang mengembalikan snapshot untuk konteks tertentu. */
export function permissionSnapshotStore(
  ctx: PermissionContext,
): Readable<PermissionSnapshot> {
  return derived(inner, (s) => s.entries[keyOf(ctx)] ?? makeEmpty());
}
