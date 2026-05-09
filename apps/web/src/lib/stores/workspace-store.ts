// apps/web/src/lib/stores/workspace-store.ts
//
// State ringan untuk dashboard workspace/board. Data utama tetap datang lewat
// POST /auth/session; store ini menyimpan workspace yang dipilih dan list
// board yang dibaca ulang via /workspaces/:id/boards (setelah Tahap 10 nanti
// ditambah data yang lebih kaya).

import { derived, get, writable, type Readable } from 'svelte/store';
import type { VisibleBoard, VisibleWorkspace } from '../api/auth-api.js';
import { listBoardsForWorkspace, type BoardSummary } from '../api/board-api.js';
import { ApiClientError } from '../api/errors.js';
import { translateApiErrorCode } from '../i18n/errors.js';

export interface WorkspaceStoreState {
  workspaces: VisibleWorkspace[];
  selectedWorkspaceId: string | null;
  visibleBoards: VisibleBoard[];
  /** Cache list board per workspace dari endpoint /workspaces/:id/boards. */
  detailedBoards: Record<string, BoardSummary[]>;
  loadingWorkspaceId: string | null;
  loadError: string | null;
}

const initialState: WorkspaceStoreState = {
  workspaces: [],
  selectedWorkspaceId: null,
  visibleBoards: [],
  detailedBoards: {},
  loadingWorkspaceId: null,
  loadError: null,
};

function createWorkspaceStore() {
  const inner = writable<WorkspaceStoreState>(initialState);

  return {
    subscribe: inner.subscribe,

    hydrateFromSession(params: {
      workspaces: VisibleWorkspace[];
      boards: VisibleBoard[];
    }): void {
      inner.update((s) => {
        const hadSelection =
          s.selectedWorkspaceId &&
          params.workspaces.some((w) => w.id === s.selectedWorkspaceId);
        const fallback = params.workspaces[0]?.id ?? null;
        return {
          ...s,
          workspaces: params.workspaces,
          visibleBoards: params.boards,
          selectedWorkspaceId: hadSelection ? s.selectedWorkspaceId : fallback,
        };
      });
    },

    selectWorkspace(workspaceId: string | null): void {
      inner.update((s) => ({ ...s, selectedWorkspaceId: workspaceId }));
    },

    async ensureBoardsLoaded(workspaceId: string): Promise<void> {
      const state = get(inner);
      if (state.detailedBoards[workspaceId]) return;
      inner.update((s) => ({ ...s, loadingWorkspaceId: workspaceId, loadError: null }));
      try {
        const { boards } = await listBoardsForWorkspace(workspaceId);
        inner.update((s) => ({
          ...s,
          detailedBoards: { ...s.detailedBoards, [workspaceId]: boards },
          loadingWorkspaceId:
            s.loadingWorkspaceId === workspaceId ? null : s.loadingWorkspaceId,
        }));
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.friendlyMessage
            : translateApiErrorCode('UNKNOWN');
        inner.update((s) => ({
          ...s,
          loadingWorkspaceId:
            s.loadingWorkspaceId === workspaceId ? null : s.loadingWorkspaceId,
          loadError: message,
        }));
      }
    },

    reset(): void {
      inner.set(initialState);
    },
  };
}

export const workspaceStore = createWorkspaceStore();

export const selectedWorkspaceStore: Readable<VisibleWorkspace | null> = derived(
  workspaceStore,
  ($s) => {
    if (!$s.selectedWorkspaceId) return null;
    return $s.workspaces.find((w) => w.id === $s.selectedWorkspaceId) ?? null;
  },
);

export const visibleBoardsForSelectedWorkspaceStore: Readable<VisibleBoard[]> = derived(
  workspaceStore,
  ($s) => {
    if (!$s.selectedWorkspaceId) return [];
    return $s.visibleBoards.filter((b) => b.workspace_id === $s.selectedWorkspaceId);
  },
);
