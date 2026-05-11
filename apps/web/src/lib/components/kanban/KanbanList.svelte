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

  // Long-press activation delay untuk touch devices (ms).
  // 2 detik agar tidak konflik dengan tap-to-open dan scroll.
  const TOUCH_CARD_DRAG_DELAY_MS = 2000;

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

  // Kartu yang lolos filter — untuk display. DnD tetap pakai displayCards penuh
  // agar posisi drag tidak kacau saat filter aktif.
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
      : null, // null = semua visible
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
    // Cari source list sebelum drop.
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

  // Helper cari source list dari kanban-store snapshot.
  function findSourceListId(cardId: string): string | null {
    // Ambil dari window store snapshot via kanbanStore subscriber tidak praktis;
    // sebagai gantinya, manfaatkan memoisasi: saat svelte-dnd-action menyerahkan
    // "items" list target, berarti source list tidak lagi punya card.
    // Kita memakai snapshot dari list.cards; untuk cross-list, kita perlu akses
    // seluruh papan — store-nya ada di kanbanStore, tetapi komponen ini tidak
    // subscribe. Kita fallback membaca via import dinamis.
    const current = currentSnapshotListIds();
    return current.get(cardId) ?? null;
  }

  // Resolved dari kanbanStore subscriber — kita subscribe sekali saja.
  let snapshotCardToList = $state(new Map<string, string>());
  let snapshotOtherLists = $state<{ id: string; name: string }[]>([]);
  const unsubSnapshot = kanbanStore.subscribe((s) => {
    if (!s.snapshot) return;
    const map = new Map<string, string>();
    for (const l of s.snapshot.lists) {
      for (const c of l.cards) map.set(c.id, l.id);
    }
    snapshotCardToList = map;
    // List lain di board ini (exclude list saat ini, exclude archived)
    snapshotOtherLists = s.snapshot.lists
      .filter((l) => l.id !== list.id && !l.archived_at)
      .map((l) => ({ id: l.id, name: l.name }));
  });
  function currentSnapshotListIds(): Map<string, string> {
    return snapshotCardToList;
  }

  onDestroy(() => unsubSnapshot());

  // Map list color ID ke Tailwind
  // dari hue yang sama (Trello-style). Yellow/lime pakai -600 karena -700 terlalu gelap.
  const LIST_COLOR_BG: Record<string, { bg: string; text: string; textMuted: string }> = {
    green:  { bg: 'bg-emerald-700', text: 'text-emerald-50', textMuted: 'text-emerald-200' },
    yellow: { bg: 'bg-amber-600',   text: 'text-amber-50',   textMuted: 'text-amber-200' },
    orange: { bg: 'bg-orange-700',  text: 'text-orange-50',  textMuted: 'text-orange-200' },
    red:    { bg: 'bg-rose-700',    text: 'text-rose-50',    textMuted: 'text-rose-200' },
    purple: { bg: 'bg-violet-700',  text: 'text-violet-50',  textMuted: 'text-violet-200' },
    blue:   { bg: 'bg-blue-700',    text: 'text-blue-50',    textMuted: 'text-blue-200' },
    teal:   { bg: 'bg-teal-700',    text: 'text-teal-50',    textMuted: 'text-teal-200' },
    lime:   { bg: 'bg-lime-600',    text: 'text-lime-50',    textMuted: 'text-lime-200' },
    pink:   { bg: 'bg-pink-700',    text: 'text-pink-50',    textMuted: 'text-pink-200' },
    gray:   { bg: 'bg-slate-600',   text: 'text-slate-50',   textMuted: 'text-slate-300' },
  };
  const DEFAULT_LIST_STYLE = { bg: 'bg-slate-100', text: 'text-slate-800', textMuted: 'text-slate-500' };
  const listStyle = $derived(
    list.color && LIST_COLOR_BG[list.color] ? LIST_COLOR_BG[list.color] : DEFAULT_LIST_STYLE,
  );
  // Hover state untuk button di dalam list berwarna: overlay dark 20%
  const hoverBg = $derived(list.color && LIST_COLOR_BG[list.color] ? 'hover:bg-black/20' : 'hover:bg-slate-200');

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
  class="flex shrink-0 flex-col gap-1.5 rounded-xl p-2 shadow-sm ring-1 ring-black/[0.06] {listStyle.bg} {isCollapsed ? 'hidden md:flex md:w-12 md:cursor-pointer md:items-center' : 'w-full md:w-72'}"
  aria-label={`Daftar ${list.name}`}
>
  <header class="flex items-center gap-1 px-1 py-0.5 {isCollapsed && !isMobile ? 'hidden' : isCollapsed && isMobile ? 'hidden' : ''}">
    {#if !isMobile}
    <button
      type="button"
      onclick={handleToggleCollapse}
      aria-label={isCollapsed ? 'Buka daftar' : 'Sembunyikan daftar'}
      class="hidden md:flex h-7 w-7 items-center justify-center rounded-md {listStyle.textMuted} {hoverBg} disabled:cursor-not-allowed disabled:opacity-50"
      disabled={!canTogglePreference}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        class="h-4 w-4 transition-transform {isCollapsed ? '-rotate-90' : 'rotate-0'}"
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
          class="w-full rounded-md border border-brand-300 bg-white px-2 py-1 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      {:else}
        <button
          type="button"
          onclick={() => (canUpdateList ? startRename() : undefined)}
          disabled={!canUpdateList}
          class="w-full truncate rounded-md px-2 py-1 text-left text-base font-semibold {listStyle.text} {hoverBg} disabled:cursor-default disabled:hover:bg-transparent"
        >
          {list.name}
        </button>
      {/if}
    </div>

    <span class="text-sm font-medium {listStyle.textMuted}">{list.card_count}</span>

    <!-- Color swatch picker -->
    {#if canUpdateList}
      <div class="relative">
        <button
          type="button"
          onclick={() => (colorPickerOpen = !colorPickerOpen)}
          class="flex h-7 w-7 items-center justify-center rounded-md {listStyle.textMuted} {hoverBg}"
          aria-label="Ubah warna daftar"
          title="Ubah warna daftar"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="10" cy="10" r="6" />
            <path d="M10 4v12M4 10h12" />
          </svg>
        </button>
        {#if colorPickerOpen}
          <div
            class="absolute right-0 top-8 z-20 w-48 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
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
              class="mt-2 flex w-full items-center justify-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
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
      class="flex flex-col gap-2 overflow-y-auto px-1 pb-1 pt-0.5"
      style="min-height: 4px; {isMobile ? '' : 'max-height: 75vh;'}"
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
        <p class="px-2 py-3 text-center text-xs text-slate-500">Belum ada kartu.</p>
      {:else if visibleCardIds !== null && visibleCardIds.size === 0}
        <p class="px-2 py-3 text-center text-xs text-slate-400 italic">Tidak ada kartu yang cocok dengan filter.</p>
      {/if}
    </div>

    {#if canCreateCard}
      <div class="px-1 pb-1">
        <AddCardComposer onSubmit={handleCreateCard} />
      </div>
    {/if}
  {:else}
    <!-- Collapsed state: narrow strip (desktop only) -->
    {#if !isMobile}
    <button
      type="button"
      onclick={handleToggleCollapse}
      class="flex w-full flex-col items-center gap-2 rounded-lg py-2 text-base {listStyle.text} {hoverBg}"
      aria-label="Buka daftar {list.name}"
    >
      <!-- Chevron ikon -->
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 shrink-0 {listStyle.textMuted} -rotate-90" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 8l5 5 5-5" />
      </svg>
      <!-- Nama list — writing-mode vertical-rl (head-to-right, baca miring ke kanan, Trello-style) -->
      <span
        class="whitespace-nowrap font-semibold"
        style="writing-mode: vertical-rl;"
      >
        {list.name}
      </span>
      <!-- Card count di bawah -->
      <span class="shrink-0 text-sm tabular-nums {listStyle.textMuted}">{list.card_count}</span>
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
