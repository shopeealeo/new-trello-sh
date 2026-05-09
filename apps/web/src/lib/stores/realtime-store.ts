// apps/web/src/lib/stores/realtime-store.ts
//
// Memuat status koneksi realtime, subscribe ke Firebase RTDB untuk papan +
// ruang kerja aktif, dan meneruskan event ke kanban-store. Sengaja tidak
// menulis apa pun ke RTDB — frontend hanya listener.

import { derived, get, writable, type Readable } from 'svelte/store';
import { browser } from '$app/environment';
import type {
  RealtimeConnectionStatus,
  RealtimeEventEnvelope,
} from '@new-trello/shared';
import {
  subscribeToBoardEvents,
  subscribeToWorkspaceEvents,
  type SubscribeResult,
} from '../firebase/realtime.js';
import { kanbanStore } from './kanban-store.js';
import { mediaStore } from './media-store.js';
import { sessionStore } from './session-store.js';
import { toastStore } from './toast-store.js';
import { commentStore } from './comment-store.js';
import { activityStore } from './activity-store.js';

export interface RealtimeStoreState {
  connectionStatus: RealtimeConnectionStatus;
  activeBoardId: string | null;
  activeWorkspaceId: string | null;
  lastError: string | null;
  lastEventAt: number | null;
}

const initialState: RealtimeStoreState = {
  connectionStatus: 'idle',
  activeBoardId: null,
  activeWorkspaceId: null,
  lastError: null,
  lastEventAt: null,
};

function createRealtimeStore() {
  const inner = writable<RealtimeStoreState>(initialState);
  let boardSubscription: SubscribeResult | null = null;
  let workspaceSubscription: SubscribeResult | null = null;

  function setStatus(status: RealtimeConnectionStatus, error: string | null = null) {
    inner.update((s) => ({ ...s, connectionStatus: status, lastError: error }));
  }

  function handleConnection(connected: boolean) {
    inner.update((s) => {
      if (connected) {
        return {
          ...s,
          connectionStatus: 'connected',
          lastError: null,
        };
      }
      // Kalau kita punya langganan aktif, status turun ke reconnecting.
      const hadActive =
        boardSubscription !== null || workspaceSubscription !== null;
      return {
        ...s,
        connectionStatus: hadActive ? 'reconnecting' : 'disconnected',
      };
    });
  }

  function handleIncomingEvent(envelope: RealtimeEventEnvelope) {
    inner.update((s) => ({ ...s, lastEventAt: Date.now() }));
    const entity = envelope.entity_type;
    if (entity === 'list' || entity === 'card') {
      const status = kanbanStore.applyRemoteEvent(envelope);
      if (status === 'applied') {
        // Tidak mengirim toast untuk movement agar tidak noisy.
      }
      return;
    }
    if (entity === 'comment') {
      commentStore.applyRealtimeCommentEvent(envelope);
      // Refresh activity timeline bila sedang aktif dalam scope papan/kartu
      // yang sama (D1 tetap source of truth).
      void activityStore.refresh();
      return;
    }
    if (entity === 'attachment') {
      mediaStore.applyRealtimeAttachmentEvent({
        entity_type: envelope.entity_type,
        action: envelope.action,
        entity_id: envelope.entity_id,
        workspace_id: envelope.workspace_id,
        board_id: envelope.board_id,
        payload: envelope.payload,
        after: envelope.after,
        mutation_id: envelope.mutation_id,
      });
      void activityStore.refresh();
      return;
    }
    // Event non-Kanban (workspace/board/member/permission/invitation).
    // Strategi sederhana: refresh sesi sehingga sidebar workspaces/visible_boards
    // memperbarui diri. Kita tidak refetch Kanban.
    void refreshSessionForStructuralEvent(envelope);
    void activityStore.refresh();
  }

  async function refreshSessionForStructuralEvent(
    envelope: RealtimeEventEnvelope,
  ): Promise<void> {
    const relevant = new Set<RealtimeEventEnvelope['entity_type']>([
      'workspace',
      'board',
      'workspace_member',
      'board_member',
      'workspace_invitation',
      'board_invitation',
      'board_permission',
      'member',
      'permission',
    ]);
    if (!relevant.has(envelope.entity_type)) return;
    await sessionStore.refresh();
  }

  function start(params: {
    workspaceId: string | null;
    boardId: string | null;
  }): void {
    if (!browser) return;
    stop();
    inner.update((s) => ({
      ...s,
      activeBoardId: params.boardId,
      activeWorkspaceId: params.workspaceId,
      connectionStatus: 'connecting',
      lastError: null,
    }));
    try {
      if (params.workspaceId) {
        workspaceSubscription = subscribeToWorkspaceEvents(
          params.workspaceId,
          handleIncomingEvent,
          {
            onConnection: handleConnection,
            onInvalid: (_raw, _issues) =>
              console.warn('[realtime] envelope workspace tidak valid, di-skip.'),
          },
        );
      }
      if (params.boardId) {
        boardSubscription = subscribeToBoardEvents(
          params.boardId,
          handleIncomingEvent,
          {
            onConnection: handleConnection,
            onInvalid: (_raw, _issues) =>
              console.warn('[realtime] envelope board tidak valid, di-skip.'),
          },
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan realtime.';
      setStatus('error', message);
      toastStore.error('Koneksi realtime bermasalah.');
    }
  }

  function stop(): void {
    boardSubscription?.unsubscribe();
    workspaceSubscription?.unsubscribe();
    boardSubscription = null;
    workspaceSubscription = null;
    inner.update((s) => ({
      ...s,
      connectionStatus: 'idle',
      activeBoardId: null,
      activeWorkspaceId: null,
    }));
  }

  return {
    subscribe: inner.subscribe,

    startWorkspaceRealtime(workspaceId: string): void {
      const state = get(inner);
      start({ workspaceId, boardId: state.activeBoardId });
    },

    startBoardRealtime(params: { workspaceId: string; boardId: string }): void {
      start(params);
    },

    stopBoardRealtime(): void {
      boardSubscription?.unsubscribe();
      boardSubscription = null;
      inner.update((s) => ({ ...s, activeBoardId: null }));
    },

    stopWorkspaceRealtime(): void {
      workspaceSubscription?.unsubscribe();
      workspaceSubscription = null;
      inner.update((s) => ({ ...s, activeWorkspaceId: null }));
    },

    stopAll(): void {
      stop();
    },

    reset(): void {
      stop();
      inner.set(initialState);
    },
  };
}

export const realtimeStore = createRealtimeStore();

export const realtimeConnectionStatusStore: Readable<RealtimeConnectionStatus> =
  derived(realtimeStore, ($s) => $s.connectionStatus);

export const realtimeStatusLabels: Record<RealtimeConnectionStatus, string> = {
  idle: 'Tidak aktif',
  connecting: 'Menghubungkan...',
  connected: 'Terhubung',
  reconnecting: 'Menghubungkan ulang...',
  disconnected: 'Koneksi realtime terputus',
  error: 'Realtime bermasalah',
};
