// apps/web/src/lib/stores/kanban-store.ts
//
// Store Kanban dengan pola optimistic + rollback + refetch-on-conflict.
// Source of truth tetap D1 via Worker; store ini menjaga cache lokal papan
// aktif dan setiap mutation:
//   1. snapshot state sebelumnya,
//   2. patch lokal,
//   3. panggil API,
//   4. pada sukses merge server response,
//   5. pada 409 rollback + refetch snapshot,
//   6. pada 403 rollback + reload permission store,
//   7. pada error lain rollback + toast Bahasa Indonesia.

import { derived, get, writable, type Readable } from 'svelte/store';
import {
  getInitialPosition,
  getPositionAfter,
  getPositionBetween,
} from '@new-trello/shared';
import {
  archiveCard as apiArchiveCard,
  archiveList as apiArchiveList,
  createCard as apiCreateCard,
  createList as apiCreateList,
  deleteCard as apiDeleteCard,
  deleteList as apiDeleteList,
  getKanban,
  moveCard as apiMoveCard,
  moveList as apiMoveList,
  restoreCard as apiRestoreCard,
  restoreList as apiRestoreList,
  updateCard as apiUpdateCard,
  updateList as apiUpdateList,
  updateListPreference as apiUpdateListPreference,
  type CardPriority,
  type KanbanCardRow,
  type KanbanListWithCards,
  type KanbanSnapshot,
} from '../api/board-api.js';
import { ApiClientError } from '../api/errors.js';
import { createMutationId } from '../api/client.js';
import { transtoneApiErrorCode } from '../i18n/errors.js';
import { toastStore } from './toast-store.js';
import { permissionStore } from './permission-store.js';
import { applyRemoteEnvelope, REALTIME_APPLY_STATUS } from './kanban-realtime-apply.js';
import type { RealtimeApplyResult, RealtimeEventEnvelope } from '@new-trello/shared';

export interface KanbanStoreState {
  boardId: string | null;
  snapshot: KanbanSnapshot | null;
  loading: boolean;
  refetching: boolean;
  error: string | null;
  lastLoadedAt: number | null;
}

const initialState: KanbanStoreState = {
  boardId: null,
  snapshot: null,
  loading: false,
  refetching: false,
  error: null,
  lastLoadedAt: null,
};

function cloneSnapshot(snapshot: KanbanSnapshot): KanbanSnapshot {
  return {
    board: { ...snapshot.board },
    lists: snapshot.lists.map((l) => ({
      ...l,
      cards: l.cards.map((c) => ({ ...c })),
    })),
  };
}

function friendly(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.friendlyMessage;
  return fallback ?? transtoneApiErrorCode('UNKNOWN');
}

function createStore() {
  const inner = writable<KanbanStoreState>(initialState);
  // Pending mutation yang dibuat frontend sendiri — event RTDB dengan
  // mutation_id di sini akan di-ignore untuk menghindari double-apply.
  // Simpan dengan timestamp supaya bisa di-prune setelah beberapa detik.
  const knownMutationIds = new Map<string, number>();
  // Event yang sudah di-apply. TTL sederhana melalui ukuran maksimum.
  const processedEventIds = new Map<string, number>();
  const PROCESSED_EVENTS_LIMIT = 1000;
  const MUTATION_TTL_MS = 30_000;

  function rememberMutationId(mutationId: string): void {
    knownMutationIds.set(mutationId, Date.now());
  }
  function acknowledgeMutation(mutationId: string): void {
    // Delay hapus sedikit supaya event RTDB yang datang setelah response
    // tetap ter-ignore.
    setTimeout(() => knownMutationIds.delete(mutationId), MUTATION_TTL_MS);
  }
  function rememberEventId(eventId: string): void {
    processedEventIds.set(eventId, Date.now());
    if (processedEventIds.size > PROCESSED_EVENTS_LIMIT) {
      // Buang 10% entri tertua.
      const cutoff = PROCESSED_EVENTS_LIMIT - Math.floor(PROCESSED_EVENTS_LIMIT / 10);
      const entries = [...processedEventIds.entries()].sort(
        (a, b) => a[1] - b[1],
      );
      for (let i = 0; i < entries.length - cutoff; i += 1) {
        processedEventIds.delete(entries[i]![0]);
      }
    }
  }
  function snapshotMutationIds(): Set<string> {
    return new Set(knownMutationIds.keys());
  }
  function snapshotEventIds(): Set<string> {
    return new Set(processedEventIds.keys());
  }

  function setSnapshot(snapshot: KanbanSnapshot) {
    inner.update((s) => ({ ...s, snapshot, error: null }));
  }

  async function withOptimistic<T>(params: {
    apply: (current: KanbanSnapshot) => KanbanSnapshot;
    run: () => Promise<T>;
    merge?: (current: KanbanSnapshot, result: T) => KanbanSnapshot;
    fallbackErrorMessage: string;
    refetchPermissions?: { workspaceId: string; boardId: string } | null;
    /** Mutation_id lokal untuk event echo ignore (opsional). */
    mutationId?: string;
  }): Promise<T | null> {
    const state = get(inner);
    const snapshotBefore = state.snapshot ? cloneSnapshot(state.snapshot) : null;
    if (!snapshotBefore) return null;
    if (params.mutationId) rememberMutationId(params.mutationId);
    inner.update((s) => ({
      ...s,
      snapshot: params.apply(cloneSnapshot(snapshotBefore)),
    }));
    try {
      const result = await params.run();
      if (params.merge) {
        inner.update((s) => ({
          ...s,
          snapshot: s.snapshot ? params.merge!(s.snapshot, result) : s.snapshot,
        }));
      }
      if (params.mutationId) acknowledgeMutation(params.mutationId);
      return result;
    } catch (err) {
      // Rollback.
      inner.update((s) => ({ ...s, snapshot: snapshotBefore }));
      if (params.mutationId) acknowledgeMutation(params.mutationId);
      if (err instanceof ApiClientError) {
        if (err.status === 409) {
          toastStore.warning(
            'Data sudah diperbarui oleh pengguna lain. Memuat ulang data terbaru.',
          );
          await refetch();
          return null;
        }
        if (err.status === 403) {
          toastStore.error('Akses ditolak.');
          if (params.refetchPermissions) {
            await permissionStore.load(
              {
                workspaceId: params.refetchPermissions.workspaceId,
                boardId: params.refetchPermissions.boardId,
              },
              { force: true },
            );
          }
          return null;
        }
        if (err.code === 'NETWORK_ERROR') {
          toastStore.error('Koneksi bermasalah. Perubahan dibatalkan.');
          return null;
        }
        toastStore.error(err.friendlyMessage ?? params.fallbackErrorMessage);
        return null;
      }
      toastStore.error(params.fallbackErrorMessage);
      return null;
    }
  }

  async function load(boardId: string): Promise<KanbanSnapshot | null> {
    inner.update((s) => ({
      ...s,
      boardId,
      loading: s.boardId !== boardId,
      refetching: s.boardId === boardId,
      error: null,
    }));
    try {
      const snapshot = await getKanban(boardId);
      inner.set({
        boardId,
        snapshot,
        loading: false,
        refetching: false,
        error: null,
        lastLoadedAt: Date.now(),
      });
      return snapshot;
    } catch (err) {
      const message = friendly(err, 'Gagal memuat papan.');
      inner.update((s) => ({
        ...s,
        loading: false,
        refetching: false,
        error: message,
      }));
      return null;
    }
  }

  async function refetch(): Promise<void> {
    const state = get(inner);
    if (!state.boardId) return;
    await load(state.boardId);
  }

  // ----------------- List mutations -----------------

  async function createList(name: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot || !state.boardId) return;
    const trimmed = name.trim();
    if (trimmed.length === 0) return;

    const boardId = state.boardId;
    const newListId = createMutationId();
    const lastPosition =
      state.snapshot.lists.length === 0
        ? null
        : state.snapshot.lists[state.snapshot.lists.length - 1]!.position;
    const position = lastPosition ? getPositionAfter(lastPosition) : getInitialPosition();

    const now = Date.now();
    const optimisticList: KanbanListWithCards = {
      id: newListId,
      workspace_id: state.snapshot.board.workspace_id,
      board_id: boardId,
      name: trimmed,
      position,
      created_by: '',
      created_at: now,
      updated_at: now,
      archived_at: null,
      deleted_at: null,
      server_revision: 1,
      is_collapsed: false,
      card_count: 0,
      cards: [],
    };

    await withOptimistic<{ list: unknown }>({
      fallbackErrorMessage: 'Gagal membuat daftar. Silakan coba lagi.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId,
      },
      apply: (cur) => ({
        ...cur,
        lists: [...cur.lists, optimisticList],
      }),
      run: () =>
        apiCreateList(boardId, {
          id: newListId,
          mutation_id: createMutationId(),
          name: trimmed,
          position,
        }),
      merge: (cur, res) => {
        const serverList = (res as { list?: KanbanListWithCards }).list;
        if (!serverList) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === newListId
              ? {
                  ...l,
                  ...serverList,
                  is_collapsed: false,
                  card_count: 0,
                  cards: [],
                }
              : l,
          ),
        };
      },
    });

    if (get(inner).error == null) {
      toastStore.success('Daftar berhasil dibuat.');
    }
  }

  async function updateList(
    listId: string,
    patch: { name?: string; color?: string | null },
  ): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const existing = state.snapshot.lists.find((l) => l.id === listId);
    if (!existing) return;

    const trimmed = patch.name?.trim();
    const nameChanged = trimmed !== undefined && trimmed !== existing.name;
    const colorChanged = patch.color !== undefined && patch.color !== existing.color;
    if (!nameChanged && !colorChanged) return;

    await withOptimistic({
      fallbackErrorMessage: 'Gagal memperbarui daftar. Silakan coba lagi.',
      refetchPermissions: state.snapshot
        ? {
            workspaceId: state.snapshot.board.workspace_id,
            boardId: state.snapshot.board.id,
          }
        : null,
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) =>
          l.id === listId
            ? {
                ...l,
                ...(nameChanged ? { name: trimmed! } : {}),
                ...(colorChanged ? { color: patch.color! } : {}),
              }
            : l,
        ),
      }),
      run: () =>
        apiUpdateList(listId, {
          mutation_id: createMutationId(),
          expected_revision: existing.server_revision,
          ...(nameChanged ? { name: trimmed } : {}),
          ...(colorChanged ? { color: patch.color } : {}),
        }),
      merge: (cur, res) => {
        const serverList = (res as { list?: KanbanListWithCards }).list;
        if (!serverList) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === listId
              ? { ...l, ...serverList, cards: l.cards, card_count: l.card_count, is_collapsed: l.is_collapsed }
              : l,
          ),
        };
      },
    });

    toastStore.success('Daftar berhasil diperbarui.');
  }

  async function moveListByPosition(
    listId: string,
    newIndex: number,
  ): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const currentLists = state.snapshot.lists;
    const movingList = currentLists.find((l) => l.id === listId);
    if (!movingList) return;

    // Sorted tanpa listId.
    const others = currentLists.filter((l) => l.id !== listId);
    const prev = newIndex > 0 ? others[newIndex - 1]?.position ?? null : null;
    const next = newIndex < others.length ? others[newIndex]?.position ?? null : null;

    let position: string;
    try {
      position = getPositionBetween(prev, next);
    } catch {
      toastStore.error('Posisi tujuan tidak valid.');
      return;
    }

    if (position === movingList.position) return;

    await withOptimistic({
      fallbackErrorMessage: 'Gagal memindahkan daftar. Silakan coba lagi.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => {
        const updated = cur.lists.map((l) =>
          l.id === listId ? { ...l, position } : l,
        );
        updated.sort((a, b) =>
          a.position === b.position ? 0 : a.position < b.position ? -1 : 1,
        );
        return { ...cur, lists: updated };
      },
      run: () =>
        apiMoveList(listId, {
          mutation_id: createMutationId(),
          expected_revision: movingList.server_revision,
          position,
        }),
      merge: (cur, res) => {
        const serverList = (res as { list?: { id: string; position: string; server_revision: number; updated_at: number } }).list;
        if (!serverList) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === listId
              ? {
                  ...l,
                  position: serverList.position,
                  server_revision: serverList.server_revision,
                  updated_at: serverList.updated_at,
                }
              : l,
          ),
        };
      },
    });
  }

  async function archiveList(listId: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const existing = state.snapshot.lists.find((l) => l.id === listId);
    if (!existing) return;
    await withOptimistic({
      fallbackErrorMessage: 'Gagal mengarsipkan daftar.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.filter((l) => l.id !== listId),
      }),
      run: () =>
        apiArchiveList(listId, createMutationId(), existing.server_revision),
    });
    toastStore.success('Daftar berhasil diarsipkan.');
  }

  async function deleteList(listId: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const existing = state.snapshot.lists.find((l) => l.id === listId);
    if (!existing) return;
    await withOptimistic({
      fallbackErrorMessage: 'Gagal menghapus daftar.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.filter((l) => l.id !== listId),
      }),
      run: () =>
        apiDeleteList(listId, createMutationId(), existing.server_revision),
    });
    toastStore.success('Daftar berhasil dihapus.');
  }

  async function toggleListCollapsed(listId: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const existing = state.snapshot.lists.find((l) => l.id === listId);
    if (!existing) return;
    const next = !existing.is_collapsed;
    await withOptimistic({
      fallbackErrorMessage: 'Gagal memperbarui preferensi daftar.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) =>
          l.id === listId ? { ...l, is_collapsed: next } : l,
        ),
      }),
      run: () => apiUpdateListPreference(listId, { is_collapsed: next }),
    });
  }

  /**
   * Toggle semua list di board saat ini.
   * - Jika ada minimal 1 list expanded → collapse semua.
   * - Jika semua collapsed → expand semua.
   * Optimistic update + parallel API calls.
   */
  async function toggleAllLists(): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const lists = state.snapshot.lists;
    if (lists.length === 0) return;

    const hasExpanded = lists.some((l) => !l.is_collapsed);
    const nextCollapsed = hasExpanded; // kalau ada yg expanded → semua collapse (true)

    // Daftar list yang perlu di-update (state berbeda dari target).
    const toUpdate = lists.filter((l) => l.is_collapsed !== nextCollapsed);
    if (toUpdate.length === 0) return;

    // Optimistic update langsung.
    inner.update((s) => {
      if (!s.snapshot) return s;
      return {
        ...s,
        snapshot: {
          ...s.snapshot,
          lists: s.snapshot.lists.map((l) => ({ ...l, is_collapsed: nextCollapsed })),
        },
      };
    });

    // Fire and forget — batch API calls in parallel.
    try {
      await Promise.all(
        toUpdate.map((l) =>
          apiUpdateListPreference(l.id, { is_collapsed: nextCollapsed }),
        ),
      );
    } catch {
      // Rollback kalau gagal.
      await refetch();
      toastStore.error('Gagal memperbarui preferensi daftar.');
    }
  }

  // ----------------- Card mutations -----------------

  async function createCard(listId: string, title: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    const trimmed = title.trim();
    if (trimmed.length === 0) return;
    const targetList = state.snapshot.lists.find((l) => l.id === listId);
    if (!targetList) return;

    const newCardId = createMutationId();
    const lastPosition =
      targetList.cards.length === 0
        ? null
        : targetList.cards[targetList.cards.length - 1]!.position;
    const position = lastPosition ? getPositionAfter(lastPosition) : getInitialPosition();
    const now = Date.now();

    const optimisticCard: KanbanCardRow = {
      id: newCardId,
      workspace_id: targetList.workspace_id,
      board_id: targetList.board_id,
      list_id: listId,
      title: trimmed,
      description: null,
      position,
      status: 'active',
      priority: null,
      due_at: null,
      completed_at: null,
      created_by: '',
      created_at: now,
      updated_at: now,
      archived_at: null,
      deleted_at: null,
      server_revision: 1,
    };

    await withOptimistic({
      fallbackErrorMessage: 'Gagal membuat kartu. Silakan coba lagi.',
      refetchPermissions: {
        workspaceId: targetList.workspace_id,
        boardId: targetList.board_id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) =>
          l.id === listId
            ? {
                ...l,
                cards: [...l.cards, optimisticCard],
                card_count: l.card_count + 1,
              }
            : l,
        ),
      }),
      run: () =>
        apiCreateCard(listId, {
          id: newCardId,
          mutation_id: createMutationId(),
          title: trimmed,
        }),
      merge: (cur, res) => {
        const serverCard = (res as { card?: KanbanCardRow }).card;
        if (!serverCard) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === listId
              ? {
                  ...l,
                  cards: l.cards.map((c) =>
                    c.id === newCardId ? serverCard : c,
                  ),
                }
              : l,
          ),
        };
      },
    });

    toastStore.success('Kartu berhasil dibuat.');
  }

  async function updateCard(
    cardId: string,
    patch: {
      title?: string;
      description?: string | null;
      priority?: CardPriority | null;
      due_at?: number | null;
      cover_attachment_id?: string | null;
    },
  ): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    let existing: KanbanCardRow | null = null;
    let listIdOfCard: string | null = null;
    for (const l of state.snapshot.lists) {
      const match = l.cards.find((c) => c.id === cardId);
      if (match) {
        existing = match;
        listIdOfCard = l.id;
        break;
      }
    }
    if (!existing || !listIdOfCard) return;

    // Hindari mutation kosong.
    const hasChange =
      (patch.title !== undefined && patch.title !== existing.title) ||
      (patch.description !== undefined && patch.description !== existing.description) ||
      (patch.priority !== undefined && patch.priority !== existing.priority) ||
      (patch.due_at !== undefined && patch.due_at !== existing.due_at) ||
      (patch.cover_attachment_id !== undefined && patch.cover_attachment_id !== existing.cover_attachment_id);
    if (!hasChange) return;

    await withOptimistic({
      fallbackErrorMessage: 'Gagal memperbarui kartu. Silakan coba lagi.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) =>
          l.id === listIdOfCard
            ? {
                ...l,
                cards: l.cards.map((c) =>
                  c.id === cardId
                    ? {
                        ...c,
                        title: patch.title ?? c.title,
                        description:
                          patch.description === undefined
                            ? c.description
                            : patch.description,
                        priority:
                          patch.priority === undefined
                            ? c.priority
                            : patch.priority,
                        due_at:
                          patch.due_at === undefined ? c.due_at : patch.due_at,
                      }
                    : c,
                ),
              }
            : l,
        ),
      }),
      run: () => {
        const body: {
          mutation_id: string;
          expected_revision: number;
          title?: string;
          description?: string | null;
          priority?: CardPriority | null;
          due_at?: number | null;
          cover_attachment_id?: string | null;
        } = {
          mutation_id: createMutationId(),
          expected_revision: existing!.server_revision,
        };
        if (patch.title !== undefined) body.title = patch.title;
        if (patch.description !== undefined) body.description = patch.description;
        if (patch.priority !== undefined) body.priority = patch.priority;
        if (patch.due_at !== undefined) body.due_at = patch.due_at;
        if (patch.cover_attachment_id !== undefined) body.cover_attachment_id = patch.cover_attachment_id;
        return apiUpdateCard(cardId, body);
      },
      merge: (cur, res) => {
        const serverCard = (res as { card?: KanbanCardRow }).card;
        if (!serverCard) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === listIdOfCard
              ? {
                  ...l,
                  cards: l.cards.map((c) => (c.id === cardId ? serverCard : c)),
                }
              : l,
          ),
        };
      },
    });
    toastStore.success('Kartu berhasil diperbarui.');
  }

  async function moveCardOptimistic(
    cardId: string,
    sourceListId: string,
    targetListId: string,
    newIndex: number,
  ): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;

    let card: KanbanCardRow | null = null;
    for (const l of state.snapshot.lists) {
      const match = l.cards.find((c) => c.id === cardId);
      if (match) { card = match; break; }
    }
    if (!card) return;

    const targetList = state.snapshot.lists.find((l) => l.id === targetListId);
    if (!targetList) return;

    const cardsAfter = targetList.cards.filter((c) => c.id !== cardId);
    const prev = newIndex > 0 ? cardsAfter[newIndex - 1]?.position ?? null : null;
    const next = newIndex < cardsAfter.length ? cardsAfter[newIndex]?.position ?? null : null;

    let position: string;
    try {
      position = getPositionBetween(prev, next);
    } catch {
      toastStore.error('Posisi tujuan tidak valid.');
      return;
    }

    if (
      card.list_id === targetListId &&
      card.position === position
    ) {
      return;
    }

    await withOptimistic({
      fallbackErrorMessage: 'Gagal memindahkan kartu. Silakan coba lagi.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => {
        const withoutCard = cur.lists.map((l) =>
          l.id === sourceListId
            ? {
                ...l,
                cards: l.cards.filter((c) => c.id !== cardId),
                card_count: Math.max(0, l.card_count - 1),
              }
            : l,
        );
        return {
          ...cur,
          lists: withoutCard.map((l) => {
            if (l.id !== targetListId) return l;
            const movedCard: KanbanCardRow = {
              ...card!,
              list_id: targetListId,
              position,
            };
            const merged = [...l.cards.filter((c) => c.id !== cardId), movedCard];
            merged.sort((a, b) =>
              a.position === b.position ? 0 : a.position < b.position ? -1 : 1,
            );
            return {
              ...l,
              cards: merged,
              card_count:
                sourceListId === targetListId ? l.card_count : l.card_count + 1,
            };
          }),
        };
      },
      run: () =>
        apiMoveCard(cardId, {
          mutation_id: createMutationId(),
          expected_revision: card!.server_revision,
          target_list_id: targetListId,
          position,
        }),
      merge: (cur, res) => {
        const serverCard = (res as { card?: KanbanCardRow }).card;
        if (!serverCard) return cur;
        return {
          ...cur,
          lists: cur.lists.map((l) =>
            l.id === serverCard.list_id
              ? {
                  ...l,
                  cards: l.cards.map((c) =>
                    c.id === cardId ? serverCard : c,
                  ),
                }
              : l,
          ),
        };
      },
    });
  }

  async function archiveCard(cardId: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    let existing: KanbanCardRow | null = null;
    for (const l of state.snapshot.lists) {
      const match = l.cards.find((c) => c.id === cardId);
      if (match) { existing = match; break; }
    }
    if (!existing) return;

    await withOptimistic({
      fallbackErrorMessage: 'Gagal mengarsipkan kartu.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) => ({
          ...l,
          cards: l.cards.filter((c) => c.id !== cardId),
          card_count:
            l.cards.some((c) => c.id === cardId)
              ? Math.max(0, l.card_count - 1)
              : l.card_count,
        })),
      }),
      run: () =>
        apiArchiveCard(cardId, createMutationId(), existing!.server_revision),
    });
    toastStore.success('Kartu berhasil diarsipkan.');
  }

  async function deleteCard(cardId: string): Promise<void> {
    const state = get(inner);
    if (!state.snapshot) return;
    let existing: KanbanCardRow | null = null;
    for (const l of state.snapshot.lists) {
      const match = l.cards.find((c) => c.id === cardId);
      if (match) { existing = match; break; }
    }
    if (!existing) return;
    await withOptimistic({
      fallbackErrorMessage: 'Gagal menghapus kartu.',
      refetchPermissions: {
        workspaceId: state.snapshot.board.workspace_id,
        boardId: state.snapshot.board.id,
      },
      apply: (cur) => ({
        ...cur,
        lists: cur.lists.map((l) => ({
          ...l,
          cards: l.cards.filter((c) => c.id !== cardId),
          card_count:
            l.cards.some((c) => c.id === cardId)
              ? Math.max(0, l.card_count - 1)
              : l.card_count,
        })),
      }),
      run: () =>
        apiDeleteCard(cardId, createMutationId(), existing!.server_revision),
    });
    toastStore.success('Kartu berhasil dihapus.');
  }

  async function restoreCard(cardId: string, expectedRevision: number): Promise<void> {
    await withOptimistic({
      fallbackErrorMessage: 'Gagal memulihkan kartu.',
      refetchPermissions: null,
      apply: (cur) => cur,
      run: () => apiRestoreCard(cardId, createMutationId(), expectedRevision),
    });
    toastStore.success('Kartu berhasil dipulihkan.');
  }

  async function restoreList(listId: string, expectedRevision: number): Promise<void> {
    await withOptimistic({
      fallbackErrorMessage: 'Gagal memulihkan daftar.',
      refetchPermissions: null,
      apply: (cur) => cur,
      run: () => apiRestoreList(listId, createMutationId(), expectedRevision),
    });
    toastStore.success('Daftar berhasil dipulihkan.');
  }

  /**
   * Terapkan envelope event realtime ke state lokal. Dipanggil oleh
   * realtime-store setelah event valid masuk. Return status untuk keperluan
   * diagnostic/UX (misal memicu refetch saat `needs_refetch`).
   */
  function applyRemoteEvent(envelope: RealtimeEventEnvelope): RealtimeApplyResult {
    const state = get(inner);
    if (!state.snapshot) return REALTIME_APPLY_STATUS.UNKNOWN_ENTITY;
    const result = applyRemoteEnvelope(envelope, state.snapshot, {
      processedEventIds: snapshotEventIds(),
      knownMutationIds: snapshotMutationIds(),
    });
    if (result.status === REALTIME_APPLY_STATUS.APPLIED && result.snapshot) {
      rememberEventId(envelope.event_id);
      inner.update((s) => ({ ...s, snapshot: result.snapshot ?? s.snapshot }));
    } else if (
      result.status === REALTIME_APPLY_STATUS.DUPLICATE ||
      result.status === REALTIME_APPLY_STATUS.OWN_MUTATION ||
      result.status === REALTIME_APPLY_STATUS.STALE
    ) {
      // Tetap catat event_id agar tidak diproses ulang.
      rememberEventId(envelope.event_id);
    } else if (result.status === REALTIME_APPLY_STATUS.NEEDS_REFETCH) {
      rememberEventId(envelope.event_id);
      void refetchBecauseOfRealtimeConflict(result.reason ?? 'event realtime tidak lengkap');
    }
    return result.status;
  }

  async function refetchBecauseOfRealtimeConflict(reason: string): Promise<void> {
    const state = get(inner);
    if (!state.boardId) return;
    toastStore.info('Memuat ulang data terbaru...');
    console.debug('[kanban] refetch karena realtime:', reason);
    await load(state.boardId);
  }

  function registerLocalMutation(mutationId: string): void {
    rememberMutationId(mutationId);
  }

  return {
    subscribe: inner.subscribe,
    setSnapshot,
    load,
    refetch,
    createList,
    updateList,
    moveListByPosition,
    archiveList,
    restoreList,
    deleteList,
    toggleListCollapsed,
    toggleAllLists,
    createCard,
    updateCard,
    moveCardOptimistic,
    archiveCard,
    restoreCard,
    deleteCard,
    applyRemoteEvent,
    registerLocalMutation,
    acknowledgeMutation,
    refetchBecauseOfRealtimeConflict,
    reset(): void {
      inner.set(initialState);
      knownMutationIds.clear();
      processedEventIds.clear();
    },
  };
}

export const kanbanStore = createStore();

export const kanbanSnapshotStore: Readable<KanbanSnapshot | null> = derived(
  kanbanStore,
  ($s) => $s.snapshot,
);
