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
  }: Props = $props();

  // Long-press activation delay untuk touch devices (ms).
  // Mencegah konflik antara tap-to-open dan drag-to-move.
  const TOUCH_DRAG_DELAY_MS = 300;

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
  const unsubSnapshot = kanbanStore.subscribe((s) => {
    if (!s.snapshot) return;
    const map = new Map<string, string>();
    for (const l of s.snapshot.lists) {
      for (const c of l.cards) map.set(c.id, l.id);
    }
    snapshotCardToList = map;
  });
  function currentSnapshotListIds(): Map<string, string> {
    return snapshotCardToList;
  }

  onDestroy(() => unsubSnapshot());
</script>

<section
  class="flex w-72 shrink-0 flex-col gap-1.5 rounded-xl bg-slate-100 p-2 shadow-sm ring-1 ring-black/[0.04]"
  aria-label={`Daftar ${list.name}`}
>
  <header class="flex items-center gap-1 px-1 py-0.5">
    <button
      type="button"
      onclick={handleToggleCollapse}
      aria-label={isCollapsed ? 'Buka daftar' : 'Sembunyikan daftar'}
      class="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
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

    <div class="min-w-0 flex-1">
      {#if editingName}
        <input
          type="text"
          bind:value={nameDraft}
          onblur={submitRename}
          onkeydown={handleRenameKey}
          maxlength={120}
          aria-label="Nama daftar"
          class="w-full rounded-md border border-brand-300 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      {:else}
        <button
          type="button"
          onclick={() => (canUpdateList ? startRename() : undefined)}
          disabled={!canUpdateList}
          class="w-full truncate rounded-md px-2 py-1 text-left text-sm font-semibold text-slate-800 hover:bg-slate-200 disabled:cursor-default disabled:hover:bg-transparent"
        >
          {list.name}
        </button>
      {/if}
    </div>

    <span class="text-xs text-slate-500">{list.card_count}</span>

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
      class="flex flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1 pt-0.5"
      style="min-height: 4px;"
      use:dndzone={{
        items: displayCards,
        type: 'card',
        dropTargetStyle: {},
        flipDurationMs: dragFlipDurationMs,
        dragDisabled: !canMoveCard,
        dropFromOthersDisabled: !canMoveCard,
        morphDisabled: true,
        ...(isTouchDevice() ? { dragDelay: TOUCH_DRAG_DELAY_MS } : {}),
      }}
      onconsider={handleConsider}
      onfinalize={handleFinalize}
    >
      {#each displayCards as card (card.id)}
        <div animate:flip={{ duration: dragFlipDurationMs }}>
          <KanbanCard
            card={card}
            canUpdate={canUpdateCard}
            canArchive={canArchiveCard}
            canDelete={canDeleteCard}
            onOpenDetail={() => onOpenCard(card.id)}
            onEdit={() => (editingCard = card)}
            onArchive={() => kanbanStore.archiveCard(card.id)}
            onDelete={() => kanbanStore.deleteCard(card.id)}
          />
        </div>
      {/each}
      {#if displayCards.length === 0}
        <p class="px-2 py-3 text-center text-xs text-slate-500">Belum ada kartu.</p>
      {/if}
    </div>

    {#if canCreateCard}
      <div class="px-1 pb-1">
        <AddCardComposer onSubmit={handleCreateCard} />
      </div>
    {/if}
  {:else}
    <button
      type="button"
      onclick={handleToggleCollapse}
      class="flex items-center gap-1 rounded-lg px-2 py-2 text-xs text-slate-600 hover:bg-slate-200"
      aria-label="Buka daftar {list.name}"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 -rotate-90 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 8l5 5 5-5" />
      </svg>
      <span class="font-medium">{list.name}</span>
      <span class="text-slate-400">· {list.card_count}</span>
    </button>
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
