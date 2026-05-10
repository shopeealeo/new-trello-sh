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
  import type { KanbanListWithCards } from '$lib/api/board-api.js';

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
  }: Props = $props();

  let state = $state<KanbanStoreState>({
    boardId: null,
    snapshot: null,
    loading: false,
    refetching: false,
    error: null,
    lastLoadedAt: null,
  });
  let unsub: (() => void) | null = null;

  // Long-press activation delay untuk touch devices (ms).
  // Mencegah konflik antara tap-to-open dan drag-to-move.
  const TOUCH_DRAG_DELAY_MS = 200;

  function isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  onMount(() => {
    unsub = kanbanStore.subscribe((v) => (state = v));
    if (boardId) void kanbanStore.load(boardId);
  });
  onDestroy(() => {
    unsub?.();
  });

  $effect(() => {
    if (boardId && state.boardId !== boardId) {
      void kanbanStore.load(boardId);
    }
  });

  let displayLists = $derived<KanbanListWithCards[]>(state.snapshot?.lists ?? []);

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
    displayLists = state.snapshot?.lists ?? [];
  }

  async function handleCreateList(name: string) {
    await kanbanStore.createList(name);
  }
</script>

<div class="flex flex-col gap-3">
  {#if state.loading && !state.snapshot}
    <KanbanSkeleton />
  {:else if state.error}
    <KanbanConflictNotice message={state.error} onRetry={() => kanbanStore.refetch()} />
  {:else if state.snapshot}
    {#if displayLists.length === 0}
      <KanbanEmptyState canCreate={canCreateList} />
      {#if canCreateList}
        <AddListComposer onSubmit={handleCreateList} />
      {/if}
    {:else}
      <div
        class="flex flex-row gap-3 overflow-x-auto pb-3 md:snap-none snap-x snap-mandatory scroll-pl-3"
        use:dndzone={{
          items: displayLists,
          type: 'list',
          dropTargetStyle: {},
          flipDurationMs: 120,
          dragDisabled: !canMoveList,
          ...(isTouchDevice() ? { dragDelay: TOUCH_DRAG_DELAY_MS } : {}),
        }}
        onconsider={handleListConsider}
        onfinalize={handleListFinalize}
      >
        {#each displayLists as list (list.id)}
          <div animate:flip={{ duration: 120 }} class="snap-start">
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
              canTogglePreference={canTogglePreference}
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
