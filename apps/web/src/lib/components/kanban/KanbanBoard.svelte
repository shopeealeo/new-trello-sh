<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { dndzone, type DndEvent } from 'svelte-dnd-action';
  import { flip } from 'svelte/animate';
  import KanbanList from './KanbanList.svelte';
  import KanbanSkeleton from './KanbanSkeleton.svelte';
  import KanbanEmptyState from './KanbanEmptyState.svelte';
  import KanbanConflictNotice from './KanbanConflictNotice.svelte';
  import AddListComposer from './AddListComposer.svelte';
  import { kanbanStore, type KanbanStoreState } from '$lib/stores/kanban-store.js';
  import { boardFilterStore, type BoardFilter } from '$lib/stores/board-filter-store.js';
  import type { KanbanListWithCards } from '$lib/api/board-api.js';
  import { moveCardToBoard, getKanban } from '$lib/api/board-api.js';
  import { getInitialPosition } from '@new-trello/shared';
  import { createMutationId } from '$lib/api/client.js';
  import { toastStore } from '$lib/stores/toast-store.js';

  interface Props {
    boardId: string;
    canCreateList: boolean;
    canUpdateList: boolean;
    canArchiveList: boolean;
    canDeleteList: boolean;
    canMoveList: boolean;
    canTogglePreference: boolean;
    canCreateCard: boolean;
    canUpdateCard: boolean;
    canArchiveCard: boolean;
    canDeleteCard: boolean;
    canMoveCard: boolean;
    onOpenCard: (cardId: string) => void;
    /** Board lain di workspace untuk fitur pindah ke papan */
    otherBoards?: { id: string; name: string }[];
  }

  let {
    boardId,
    canCreateList,
    canUpdateList,
    canArchiveList,
    canDeleteList,
    canMoveList,
    canTogglePreference,
    canCreateCard,
    canUpdateCard,
    canArchiveCard,
    canDeleteCard,
    canMoveCard,
    onOpenCard,
    otherBoards = [],
  }: Props = $props();

  let kanbanState: KanbanStoreState = $state({
    boardId: null,
    snapshot: null,
    loading: false,
    refetching: false,
    error: null,
    lastLoadedAt: null,
  });
  let unsub: (() => void) | null = null;
  let activeFilter: BoardFilter = $state({ text: '', labelIds: new Set<string>(), assigneeIds: new Set<string>() });
  let unsubFilter: (() => void) | null = null;

  const TOUCH_DRAG_DELAY_MS = 300;

  function isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  function isMobileViewport(): boolean {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768; // md breakpoint
  }

  onMount(() => {
    unsub = kanbanStore.subscribe((v) => (kanbanState = v));
    unsubFilter = boardFilterStore.subscribe((f) => (activeFilter = f));
    if (boardId) void kanbanStore.load(boardId);
  });
  onDestroy(() => {
    unsub?.();
    unsubFilter?.();
  });

  $effect(() => {
    if (boardId && kanbanState.boardId !== boardId) {
      void kanbanStore.load(boardId);
    }
  });

  let displayLists = $derived<KanbanListWithCards[]>(kanbanState.snapshot?.lists ?? []);

  function handleListConsider(e: CustomEvent<DndEvent<KanbanListWithCards>>) {
    displayLists = e.detail.items as KanbanListWithCards[];
  }
  async function handleListFinalize(e: CustomEvent<DndEvent<KanbanListWithCards>>) {
    const finalItems = e.detail.items as KanbanListWithCards[];
    const info = e.detail.info;
    const droppedId = info.id as string | undefined;
    if (!droppedId) return;
    const newIndex = finalItems.findIndex((l) => l.id === droppedId);
    if (newIndex < 0) return;
    await kanbanStore.moveListByPosition(droppedId, newIndex);
    displayLists = kanbanState.snapshot?.lists ?? [];
  }

  async function handleCreateList(name: string) {
    await kanbanStore.createList(name);
  }

  async function handleMoveCardToBoard(cardId: string, targetBoardId: string, targetListId?: string) {
    try {
      let listId = targetListId;
      if (!listId) {
        const snapshot = await getKanban(targetBoardId);
        const firstList = snapshot.lists[0];
        if (!firstList) {
          toastStore.error('Papan tujuan tidak memiliki daftar. Tambahkan daftar dulu.');
          return;
        }
        listId = firstList.id;
      }
      let card = null;
      for (const l of kanbanState.snapshot?.lists ?? []) {
        const found = l.cards.find((c) => c.id === cardId);
        if (found) { card = found; break; }
      }
      if (!card) return;
      await moveCardToBoard(cardId, {
        mutation_id: createMutationId(),
        expected_revision: card.server_revision,
        target_board_id: targetBoardId,
        target_list_id: listId,
        position: getInitialPosition(),
      });
      await kanbanStore.refetch();
      toastStore.success('Kartu berhasil dipindahkan ke papan lain.');
    } catch {
      toastStore.error('Gagal memindahkan kartu ke papan lain.');
    }
  }
</script>

<div class="flex flex-col gap-3">
  {#if kanbanState.loading && !kanbanState.snapshot}
    <KanbanSkeleton />
  {:else if kanbanState.error}
    <KanbanConflictNotice message={kanbanState.error} onRetry={() => kanbanStore.refetch()} />
  {:else if kanbanState.snapshot}
    {#if displayLists.length === 0}
      <KanbanEmptyState canCreate={canCreateList} />
      {#if canCreateList}
        <AddListComposer onSubmit={handleCreateList} />
      {/if}
    {:else}
      <div
        class="flex flex-row gap-3 overflow-x-auto pb-3 snap-x snap-mandatory scroll-pl-2 -mx-2 px-2"
        use:dndzone={{
          items: displayLists,
          type: 'list',
          dropTargetStyle: {},
          flipDurationMs: 120,
          dragDisabled: !canMoveList || isTouchDevice(),
        }}
        onconsider={handleListConsider}
        onfinalize={handleListFinalize}
      >
        {#each displayLists as list (list.id)}
          <div animate:flip={{ duration: 120 }} class="snap-start shrink-0 w-[calc(100vw-3rem)] md:w-auto">
            <KanbanList
              list={list}
              canCreateCard={canCreateCard}
              canUpdateCard={canUpdateCard}
              canArchiveCard={canArchiveCard}
              canDeleteCard={canDeleteCard}
              canMoveCard={canMoveCard}
              canUpdateList={canUpdateList}
              canArchiveList={canArchiveList}
              canDeleteList={canDeleteList}
              canTogglePreference={canTogglePreference && !isTouchDevice()}
              activeFilter={activeFilter}
              otherBoards={otherBoards}
              onMoveCardToBoard={handleMoveCardToBoard}
              isMobile={isTouchDevice()}
              {onOpenCard}
            />
          </div>
        {/each}
        {#if canCreateList}
          <AddListComposer onSubmit={handleCreateList} />
        {/if}
      </div>
    {/if}
  {/if}
</div>
