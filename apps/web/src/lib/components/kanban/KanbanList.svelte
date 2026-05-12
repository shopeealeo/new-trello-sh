<script lang="ts">
  import { onDestroy } from 'svelte';
  import { dndzone, type DndEvent } from 'svelte-dnd-action';
  import { flip } from 'svelte/animate';
  import KanbanCard from './KanbanCard.svelte';
  import AddCardComposer from './AddCardComposer.svelte';
  import ListActionsMenu from './ListActionsMenu.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import EditCardModal from './EditCardModal.svelte';
  import type { KanbanCardRow, KanbanListWithCards } from '$lib/api/board-api.js';
  import { kanbanStore } from '$lib/stores/kanban-store.js';
  import { cardMatchesFilter, type BoardFilter } from '$lib/stores/board-filter-store.js';

  interface Props {
    list: KanbanListWithCards;
    canCreateCard: boolean;
    canUpdateCard: boolean;
    canArchiveCard: boolean;
    canDeleteCard: boolean;
    canMoveCard: boolean;
    canUpdateList: boolean;
    canArchiveList: boolean;
    canDeleteList: boolean;
    canTogglePreference: boolean;
    onOpenCard: (cardId: string) => void;
    dragFlipDurationMs?: number;
    activeFilter?: BoardFilter;
    otherBoards?: { id: string; name: string }[];
    onMoveCardToBoard?: (cardId: string, boardId: string, targetListId?: string) => void;
    isMobile?: boolean;
  }

  let {
    list,
    canCreateCard,
    canUpdateCard,
    canArchiveCard,
    canDeleteCard,
    canMoveCard,
    canUpdateList,
    canArchiveList,
    canDeleteList,
    canTogglePreference,
    onOpenCard,
    dragFlipDurationMs = 120,
    activeFilter = { text: '', labelIds: new Set(), assigneeIds: new Set() },
    otherBoards = [],
    onMoveCardToBoard,
    isMobile = false,
  }: Props = $props();

  // Long-press 1.5 detik untuk touch — cukup mencegah accidental drag.
  const TOUCH_CARD_DRAG_DELAY_MS = 1500;

  function isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  let editingName = $state(false);
  let nameDraft = $state('');
  let confirmingArchive = $state(false);
  let confirmingDelete = $state(false);
  let actionBusy = $state(false);
  let editingCard = $state<KanbanCardRow | null>(null);

  const isCollapsed = $derived(list.is_collapsed);

  function startRename() {
    nameDraft = list.name;
    editingName = true;
  }

  async function submitRename() {
    const trimmed = nameDraft.trim();
    if (trimmed.length === 0 || trimmed === list.name) {
      editingName = false;
      return;
    }
    await kanbanStore.updateList(list.id, { name: trimmed });
    editingName = false;
  }

  function handleRenameKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void submitRename();
    } else if (event.key === 'Escape') {
      editingName = false;
    }
  }

  async function handleArchive() {
    actionBusy = true;
    try {
      await kanbanStore.archiveList(list.id);
      confirmingArchive = false;
    } finally {
      actionBusy = false;
    }
  }

  async function handleDelete() {
    actionBusy = true;
    try {
      await kanbanStore.deleteList(list.id);
      confirmingDelete = false;
    } finally {
      actionBusy = false;
    }
  }

  async function handleCreateCard(title: string) {
    await kanbanStore.createCard(list.id, title);
  }

  async function handleToggleCollapse() {
    if (!canTogglePreference) return;
    await kanbanStore.toggleListCollapsed(list.id);
  }

  // ---- drag and drop integration ----
  type CardItem = KanbanCardRow & { id: string };
  let displayCards = $derived(list.cards as CardItem[]);

  const isFilterOn = $derived(
    activeFilter.text.trim().length > 0 ||
    activeFilter.labelIds.size > 0 ||
    activeFilter.assigneeIds.size > 0,
  );
  const visibleCardIds = $derived(
    isFilterOn
      ? new Set(
          (list.cards as CardItem[])
            .filter((c) => cardMatchesFilter(c, activeFilter))
            .map((c) => c.id),
        )
      : null,
  );

  function handleConsider(e: CustomEvent<DndEvent<CardItem>>) {
    displayCards = e.detail.items as CardItem[];
  }

  async function handleFinalize(e: CustomEvent<DndEvent<CardItem>>) {
    const finalItems = e.detail.items as CardItem[];
    const info = e.detail.info;
    const droppedId = info.id as string | undefined;
    if (!droppedId) {
      displayCards = list.cards as CardItem[];
      return;
    }
    const newIndex = finalItems.findIndex((c) => c.id === droppedId);
    if (newIndex < 0) {
      displayCards = list.cards as CardItem[];
      return;
    }
    const draggedFromAnotherList = !list.cards.some((c) => c.id === droppedId);
    if (draggedFromAnotherList) {
      const sourceListId = findSourceListId(droppedId);
      if (!sourceListId) {
        displayCards = list.cards as CardItem[];
        return;
      }
      await kanbanStore.moveCardOptimistic(droppedId, sourceListId, list.id, newIndex);
    } else {
      await kanbanStore.moveCardOptimistic(droppedId, list.id, list.id, newIndex);
    }
    displayCards = list.cards as CardItem[];
  }

  function findSourceListId(cardId: string): string | null {
    const current = currentSnapshotListIds();
    return current.get(cardId) ?? null;
  }

  let snapshotCardToList = $state(new Map<string, string>());
  let snapshotOtherLists = $state<{ id: string; name: string }[]>([]);
  const unsubSnapshot = kanbanStore.subscribe((s) => {
    if (!s.snapshot) return;
    const map = new Map<string, string>();
    for (const l of s.snapshot.lists) {
      for (const c of l.cards) map.set(c.id, l.id);
    }
    snapshotCardToList = map;
    snapshotOtherLists = s.snapshot.lists
      .filter((l) => l.id !== list.id && !l.archived_at)
      .map((l) => ({ id: l.id, name: l.name }));
  });
  function currentSnapshotListIds(): Map<string, string> {
    return snapshotCardToList;
  }

  onDestroy(() => unsubSnapshot());

  // Color accent — top bar 3px saja, tidak flood bg.
  const LIST_ACCENT_COLORS: Record<string, string> = {
    green:  '#10b981',
    yellow: '#f59e0b',
    orange: '#f97316',
    red:    '#f43f5e',
    purple: '#8b5cf6',
    blue:   '#3b82f6',
    teal:   '#14b8a6',
    lime:   '#84cc16',
    pink:   '#ec4899',
    gray:   '#64748b',
  };
  const accentColor = $derived(list.color && LIST_ACCENT_COLORS[list.color] ? LIST_ACCENT_COLORS[list.color] : null);

  // Color swatch picker state
  let colorPickerOpen = $state(false);
  const AVAILABLE_COLORS = [
    { id: 'green', hex: '#10b981' },
    { id: 'yellow', hex: '#f59e0b' },
    { id: 'orange', hex: '#f97316' },
    { id: 'red', hex: '#f43f5e' },
    { id: 'purple', hex: '#8b5cf6' },
    { id: 'blue', hex: '#3b82f6' },
    { id: 'teal', hex: '#14b8a6' },
    { id: 'lime', hex: '#84cc16' },
    { id: 'pink', hex: '#ec4899' },
    { id: 'gray', hex: '#64748b' },
  ];

  async function handleSetColor(colorId: string | null) {
    await kanbanStore.updateList(list.id, { color: colorId });
    colorPickerOpen = false;
  }
</script>

<section
  class="flex shrink-0 flex-col gap-1.5 overflow-hidden rounded-xl border border-stone-200/80 bg-white shadow-xs {isCollapsed ? 'hidden md:flex md:w-12 md:cursor-pointer md:items-center' : 'w-[calc(100vw-3rem)] md:w-[280px]'}"
  aria-label={`Daftar ${list.name}`}
>
  <!-- Top accent bar (3px) untuk warna list -->
  {#if accentColor && !isCollapsed}
    <div class="h-[3px] w-full shrink-0" style="background-color: {accentColor};" aria-hidden="true"></div>
  {/if}

  <header class="flex items-center gap-1 bg-stone-50/60 px-3 py-2.5 {isCollapsed ? 'hidden' : ''}">
    {#if !isMobile}
      <button
        type="button"
        onclick={handleToggleCollapse}
        aria-label={isCollapsed ? 'Buka daftar' : 'Sembunyikan daftar'}
        class="hidden md:flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-600 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!canTogglePreference}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          class="h-3.5 w-3.5 transition-transform {isCollapsed ? '-rotate-90' : 'rotate-0'}"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5 8l5 5 5-5" />
        </svg>
      </button>
    {/if}

    <div class="min-w-0 flex-1">
      {#if editingName}
        <input
          type="text"
          bind:value={nameDraft}
          onblur={submitRename}
          onkeydown={handleRenameKey}
          maxlength={120}
          aria-label="Nama daftar"
          class="w-full rounded-md border border-brand-300 bg-white px-2 py-1 text-[15px] text-stone-900 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
      {:else}
        <button
          type="button"
          onclick={() => (canUpdateList ? startRename() : undefined)}
          disabled={!canUpdateList}
          class="w-full truncate rounded-md px-1.5 py-0.5 text-left text-[15px] font-semibold text-stone-800 hover:bg-stone-100 disabled:cursor-default disabled:hover:bg-transparent"
        >
          {list.name}
        </button>
      {/if}
    </div>

    <span class="inline-flex items-center rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-stone-500">
      {list.card_count}
    </span>

    {#if canUpdateList}
      <div class="relative">
        <button
          type="button"
          onclick={() => (colorPickerOpen = !colorPickerOpen)}
          class="flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-600"
          aria-label="Ubah warna daftar"
          title="Ubah warna daftar"
        >
          {#if accentColor}
            <span class="h-3 w-3 rounded-full" style="background-color: {accentColor};" aria-hidden="true"></span>
          {:else}
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="10" cy="10" r="6" />
            </svg>
          {/if}
        </button>
        {#if colorPickerOpen}
          <div
            class="absolute right-0 top-8 z-20 w-48 rounded-xl border border-stone-200 bg-white p-2 shadow-md"
            role="dialog"
            aria-label="Pilih warna daftar"
          >
            <div class="grid grid-cols-5 gap-1.5">
              {#each AVAILABLE_COLORS as color (color.id)}
                <button
                  type="button"
                  onclick={() => handleSetColor(color.id)}
                  class="h-7 w-7 rounded-md ring-offset-1 transition-all {list.color === color.id ? 'ring-2 ring-brand-500' : 'hover:scale-110'}"
                  style="background-color: {color.hex};"
                  aria-label={color.id}
                  title={color.id}
                ></button>
              {/each}
            </div>
            <button
              type="button"
              onclick={() => handleSetColor(null)}
              class="mt-2 flex w-full items-center justify-center gap-1 rounded-md px-2 py-1 text-xs text-stone-500 hover:bg-stone-100"
            >
              Hapus warna
            </button>
          </div>
        {/if}
      </div>
    {/if}

    <ListActionsMenu
      canUpdate={canUpdateList}
      canArchive={canArchiveList}
      canDelete={canDeleteList}
      onRename={startRename}
      onArchive={() => (confirmingArchive = true)}
      onDelete={() => (confirmingDelete = true)}
    />
  </header>

  {#if !isCollapsed}
    <div
      class="flex flex-col gap-2.5 overflow-y-auto px-2 py-1.5 max-h-[220px] md:max-h-[calc(100vh-280px)]"
      style="min-height: 4px;"
      use:dndzone={{
        items: displayCards,
        type: 'card',
        dropTargetStyle: {},
        flipDurationMs: dragFlipDurationMs,
        dragDisabled: !canMoveCard,
        dropFromOthersDisabled: !canMoveCard,
        morphDisabled: true,
        ...(isTouchDevice() ? { dragDelay: TOUCH_CARD_DRAG_DELAY_MS } : {}),
      }}
      onconsider={handleConsider}
      onfinalize={handleFinalize}
    >
      {#each displayCards as card (card.id)}
        <div animate:flip={{ duration: dragFlipDurationMs }} class={visibleCardIds !== null && !visibleCardIds.has(card.id) ? 'hidden' : ''}>
          <KanbanCard
            card={card}
            canUpdate={canUpdateCard}
            canArchive={canArchiveCard}
            canDelete={canDeleteCard}
            canMove={canMoveCard}
            otherLists={snapshotOtherLists}
            otherBoards={otherBoards}
            currentBoardId={list.board_id}
            currentBoardName=""
            currentListName={list.name}
            currentPosition={displayCards.filter((c) => !visibleCardIds || visibleCardIds.has(c.id)).indexOf(card) + 1}
            currentListCardCount={list.card_count}
            onOpenDetail={() => onOpenCard(card.id)}
            onEdit={() => (editingCard = card)}
            onArchive={() => kanbanStore.archiveCard(card.id)}
            onDelete={() => kanbanStore.deleteCard(card.id)}
            onMoveToList={(targetListId, _pos) => kanbanStore.moveCardOptimistic(card.id, list.id, targetListId, 9999)}
            onMoveToBoard={(boardId, targetListId, _pos) => onMoveCardToBoard?.(card.id, boardId, targetListId)}
          />
        </div>
      {/each}
      {#if displayCards.length === 0}
        <p class="px-2 py-3 text-center text-xs text-stone-500">Belum ada kartu.</p>
      {:else if visibleCardIds !== null && visibleCardIds.size === 0}
        <p class="px-2 py-3 text-center text-xs text-stone-400 italic">Tidak ada kartu yang cocok dengan filter.</p>
      {/if}
    </div>

    {#if canCreateCard}
      <div class="px-2 pb-2">
        <AddCardComposer onSubmit={handleCreateCard} />
      </div>
    {/if}
  {:else}
    <!-- Collapsed state: narrow strip (desktop only) -->
    {#if !isMobile}
      <button
        type="button"
        onclick={handleToggleCollapse}
        class="flex w-full flex-col items-center gap-2 rounded-lg py-2 text-sm text-stone-700 hover:bg-stone-50"
        aria-label="Buka daftar {list.name}"
      >
        {#if accentColor}
          <span class="h-1 w-6 rounded-full" style="background-color: {accentColor};" aria-hidden="true"></span>
        {/if}
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 shrink-0 -rotate-90 text-stone-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5 8l5 5 5-5" />
        </svg>
        <span class="whitespace-nowrap font-semibold text-stone-800" style="writing-mode: vertical-rl;">
          {list.name}
        </span>
        <span class="shrink-0 text-xs tabular-nums text-stone-500">{list.card_count}</span>
      </button>
    {/if}
  {/if}
</section>

<ConfirmDialog
  open={confirmingArchive}
  title="Arsipkan daftar ini?"
  message="Daftar yang diarsipkan dapat dipulihkan kembali nanti."
  confirmLabel="Arsipkan"
  busy={actionBusy}
  onCancel={() => (actionBusy ? undefined : (confirmingArchive = false))}
  onConfirm={handleArchive}
/>

<ConfirmDialog
  open={confirmingDelete}
  danger
  title="Hapus daftar ini?"
  message="Daftar akan dihapus dari papan."
  confirmLabel="Hapus"
  busy={actionBusy}
  onCancel={() => (actionBusy ? undefined : (confirmingDelete = false))}
  onConfirm={handleDelete}
/>

{#if editingCard}
  <EditCardModal
    open={editingCard !== null}
    card={editingCard}
    onClose={() => (editingCard = null)}
    onSave={async (patch) => {
      if (!editingCard) return;
      await kanbanStore.updateCard(editingCard.id, patch);
    }}
  />
{/if}
