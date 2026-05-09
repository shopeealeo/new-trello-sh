// apps/web/src/lib/stores/activity-store.ts

import { writable, type Writable } from 'svelte/store';
import {
  getBoardActivity,
  getCardActivity,
  getWorkspaceActivity,
  type ActivityFilters,
  type ActivityLogItem,
  type ActivityQueryResponse,
} from '../api/activity-api.js';
import { ApiClientError } from '../api/errors.js';

export type ActivityScope =
  | { kind: 'workspace'; workspaceId: string }
  | { kind: 'board'; boardId: string }
  | { kind: 'card'; cardId: string };

export interface ActivityStoreState {
  scope: ActivityScope | null;
  filters: ActivityFilters;
  items: ActivityLogItem[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  nextCursor: string | null;
}

const initialState: ActivityStoreState = {
  scope: null,
  filters: {},
  items: [],
  loading: false,
  loadingMore: false,
  error: null,
  nextCursor: null,
};

function friendly(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.friendlyMessage;
  return fallback;
}

async function fetchScope(
  scope: ActivityScope,
  filters: ActivityFilters,
): Promise<ActivityQueryResponse> {
  if (scope.kind === 'workspace') {
    return getWorkspaceActivity(scope.workspaceId, filters);
  }
  if (scope.kind === 'board') {
    return getBoardActivity(scope.boardId, filters);
  }
  return getCardActivity(scope.cardId, filters);
}

function createActivityStore() {
  const inner: Writable<ActivityStoreState> = writable(initialState);

  async function runLoad(
    scope: ActivityScope,
    filters: ActivityFilters,
    append = false,
  ): Promise<void> {
    inner.update((s) => ({
      ...s,
      scope,
      filters,
      loading: !append,
      loadingMore: append,
      error: null,
    }));
    try {
      const result = await fetchScope(scope, filters);
      inner.update((s) => ({
        ...s,
        scope,
        filters,
        items: append ? [...s.items, ...result.items] : result.items,
        nextCursor: result.next_cursor,
        loading: false,
        loadingMore: false,
      }));
    } catch (err) {
      inner.update((s) => ({
        ...s,
        loading: false,
        loadingMore: false,
        error: friendly(err, 'Gagal memuat riwayat aktivitas.'),
      }));
    }
  }

  return {
    subscribe: inner.subscribe,
    async loadWorkspaceActivity(workspaceId: string, filters: ActivityFilters = {}) {
      await runLoad({ kind: 'workspace', workspaceId }, filters);
    },
    async loadBoardActivity(boardId: string, filters: ActivityFilters = {}) {
      await runLoad({ kind: 'board', boardId }, filters);
    },
    async loadCardActivity(cardId: string, filters: ActivityFilters = {}) {
      await runLoad({ kind: 'card', cardId }, filters);
    },
    async loadMore() {
      // Snapshot current state through subscribe once.
      let snapshot: ActivityStoreState | null = null;
      inner.subscribe((s) => (snapshot = s))();
      if (!snapshot) return;
      const s = snapshot as ActivityStoreState;
      if (!s.scope || !s.nextCursor) return;
      await runLoad(s.scope, { ...s.filters, cursor: s.nextCursor }, true);
    },
    setFilters(filters: ActivityFilters) {
      inner.update((s) => ({ ...s, filters }));
    },
    async refresh() {
      let snapshot: ActivityStoreState | null = null;
      inner.subscribe((s) => (snapshot = s))();
      if (!snapshot) return;
      const s = snapshot as ActivityStoreState;
      if (!s.scope) return;
      await runLoad(s.scope, { ...s.filters, cursor: null });
    },
    clear() {
      inner.set(initialState);
    },
  };
}

export const activityStore = createActivityStore();
