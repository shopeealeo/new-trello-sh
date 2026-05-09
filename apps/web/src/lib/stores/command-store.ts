// apps/web/src/lib/stores/command-store.ts

import { get, writable, type Readable } from 'svelte/store';
import {
  searchCommandCenter,
  type CommandResultGroup,
  type CommandResultItem,
} from '../api/command-api.js';
import { ApiClientError } from '../api/errors.js';

export interface CommandStoreState {
  isOpen: boolean;
  query: string;
  groups: CommandResultGroup[];
  loading: boolean;
  error: string | null;
  selectedIndex: number;
  context: { workspaceId: string | null; boardId: string | null };
  /** Total jumlah item terflatten untuk navigasi keyboard. */
  flatItems: CommandResultItem[];
}

const initialState: CommandStoreState = {
  isOpen: false,
  query: '',
  groups: [],
  loading: false,
  error: null,
  selectedIndex: 0,
  context: { workspaceId: null, boardId: null },
  flatItems: [],
};

function flatten(groups: CommandResultGroup[]): CommandResultItem[] {
  return groups.flatMap((g) => g.items);
}

function createCommandStore() {
  const inner = writable<CommandStoreState>(initialState);
  let lastRequestId = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  async function runSearch(query: string): Promise<void> {
    const requestId = ++lastRequestId;
    inner.update((s) => ({ ...s, loading: true, error: null }));
    try {
      const { context } = get(inner);
      const result = await searchCommandCenter(query, {
        workspaceId: context.workspaceId,
        boardId: context.boardId,
      });
      if (requestId !== lastRequestId) return; // dibatalkan.
      const flat = flatten(result.groups);
      inner.update((s) => ({
        ...s,
        groups: result.groups,
        flatItems: flat,
        loading: false,
        error: null,
        selectedIndex: flat.length > 0 ? 0 : -1,
      }));
    } catch (err) {
      if (requestId !== lastRequestId) return;
      const message =
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memuat hasil pencarian.';
      inner.update((s) => ({ ...s, loading: false, error: message }));
    }
  }

  function scheduleSearch(query: string): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void runSearch(query);
    }, 150);
  }

  return {
    subscribe: inner.subscribe,

    open(context: { workspaceId: string | null; boardId: string | null } = {
      workspaceId: null,
      boardId: null,
    }): void {
      inner.update((s) => ({
        ...s,
        isOpen: true,
        context,
        query: '',
        groups: [],
        flatItems: [],
        error: null,
        selectedIndex: 0,
      }));
      void runSearch('');
    },

    close(): void {
      inner.update((s) => ({ ...s, isOpen: false }));
    },

    toggle(context: { workspaceId: string | null; boardId: string | null } = {
      workspaceId: null,
      boardId: null,
    }): void {
      const state = get(inner);
      if (state.isOpen) {
        inner.update((s) => ({ ...s, isOpen: false }));
      } else {
        this.open(context);
      }
    },

    setQuery(query: string): void {
      inner.update((s) => ({ ...s, query }));
      scheduleSearch(query);
    },

    moveSelection(delta: 1 | -1): void {
      inner.update((s) => {
        if (s.flatItems.length === 0) return s;
        const next =
          (s.selectedIndex + delta + s.flatItems.length) % s.flatItems.length;
        return { ...s, selectedIndex: next };
      });
    },

    selectCurrent(): CommandResultItem | null {
      const state = get(inner);
      const item = state.flatItems[state.selectedIndex] ?? null;
      return item;
    },

    reset(): void {
      lastRequestId += 1;
      if (debounceTimer) clearTimeout(debounceTimer);
      inner.set(initialState);
    },
  };
}

export const commandStore = createCommandStore();

export const commandStoreReadable: Readable<CommandStoreState> = {
  subscribe: commandStore.subscribe,
};
