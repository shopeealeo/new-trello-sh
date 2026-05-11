<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '$lib/components/common/Button.svelte';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { getKanban } from '$lib/api/board-api.js';
  import { portal } from '$lib/utils/portal.js';

  interface ListOption { id: string; name: string; }
  interface BoardOption { id: string; name: string; }

  interface Props {
    open: boolean;
    cardTitle: string;
    currentBoardId: string;
    currentBoardName: string;
    currentListId: string;
    currentListName: string;
    currentPosition: number; // 1-based index in current list
    currentListCardCount: number;
    otherLists: ListOption[];
    otherBoards: BoardOption[];
    onClose: () => void;
    onMoveToList: (listId: string, position: number) => void;
    onMoveToBoard: (boardId: string, listId: string, position: number) => void;
  }

  let {
    open,
    cardTitle,
    currentBoardId,
    currentBoardName,
    currentListId,
    currentListName,
    currentPosition,
    currentListCardCount,
    otherLists,
    otherBoards,
    onClose,
    onMoveToList,
    onMoveToBoard,
  }: Props = $props();

  // Selected values
  let selectedBoardId = $state('');
  let selectedListId = $state('');
  let selectedPosition = $state(1);

  // Lists for selected board (if different board selected)
  let targetBoardLists = $state<ListOption[]>([]);
  let loadingLists = $state(false);

  // Reset when modal opens
  $effect(() => {
    if (open) {
      selectedBoardId = currentBoardId;
      selectedListId = currentListId;
      selectedPosition = currentPosition;
      targetBoardLists = [];
    }
  });

  // All boards including current
  const allBoards = $derived([
    { id: currentBoardId, name: currentBoardName },
    ...otherBoards.filter((b) => b.id !== currentBoardId),
  ]);

  // Lists for current board (current + others)
  const currentBoardLists = $derived([
    { id: currentListId, name: currentListName },
    ...otherLists.filter((l) => l.id !== currentListId),
  ]);

  // Active lists to show in dropdown
  const activeLists = $derived(
    selectedBoardId === currentBoardId ? currentBoardLists : targetBoardLists,
  );

  // Position options for selected list
  const selectedList = $derived(activeLists.find((l) => l.id === selectedListId));
  const positionCount = $derived(
    selectedBoardId === currentBoardId && selectedListId === currentListId
      ? currentListCardCount
      : (targetBoardLists.find((l) => l.id === selectedListId) ? 99 : currentListCardCount),
  );
  const positionOptions = $derived(
    Array.from({ length: Math.max(positionCount, 1) }, (_, i) => i + 1),
  );

  // Reset when board changes
  $effect(() => {
    if (!open) return;
    selectedBoardId = currentBoardId;
    selectedListId = currentListId;
    selectedPosition = currentPosition;
    targetBoardLists = [];
  });

  async function handleBoardChange(boardId: string) {
    selectedBoardId = boardId;
    selectedPosition = 1;
    if (boardId === currentBoardId) {
      selectedListId = currentListId;
      targetBoardLists = [];
    } else {
      loadingLists = true;
      selectedListId = '';
      try {
        const snap = await getKanban(boardId);
        targetBoardLists = snap.lists.map((l) => ({ id: l.id, name: l.name }));
        if (targetBoardLists.length > 0) selectedListId = targetBoardLists[0]!.id;
      } catch {
        toastStore.error('Gagal memuat daftar papan tujuan.');
      } finally {
        loadingLists = false;
      }
    }
  }

  function handleMove() {
    if (!selectedListId) return;
    if (selectedBoardId === currentBoardId) {
      onMoveToList(selectedListId, selectedPosition);
    } else {
      onMoveToBoard(selectedBoardId, selectedListId, selectedPosition);
    }
    onClose();
  }

  const isSamePosition = $derived(
    selectedBoardId === currentBoardId &&
    selectedListId === currentListId &&
    selectedPosition === currentPosition,
  );
</script>

{#if open}
  <!-- Backdrop -->
  <div use:portal class="fixed inset-0 z-50 bg-slate-900/40" aria-hidden="true" onclick={onClose}></div>

  <!-- Modal -->
  <div
    use:portal
    role="dialog"
    aria-modal="true"
    aria-label="Pindah kartu"
    class="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
  >
    <!-- Header -->
    <div class="flex items-center justify-between border-b border-slate-100 px-4 py-3">
      <h2 class="text-sm font-semibold text-slate-800">Pindah Kartu</h2>
      <button
        type="button"
        onclick={onClose}
        class="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        aria-label="Tutup"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
          <path d="M5 5l10 10M15 5l-10 10" />
        </svg>
      </button>
    </div>

    <div class="flex flex-col gap-3 p-4">
      <p class="text-xs text-slate-500">Pilih tujuan untuk <span class="font-medium text-slate-700">"{cardTitle}"</span></p>

      <!-- Board selector -->
      <div class="flex flex-col gap-1">
        <label for="move-board" class="text-xs font-medium text-slate-600">Papan</label>
        <select
          id="move-board"
          value={selectedBoardId}
          onchange={(e) => handleBoardChange((e.target as HTMLSelectElement).value)}
          class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
        >
          {#each allBoards as board (board.id)}
            <option value={board.id}>{board.name}{board.id === currentBoardId ? ' (papan ini)' : ''}</option>
          {/each}
        </select>
      </div>

      <!-- List + Position row -->
      <div class="flex gap-2">
        <div class="flex flex-1 flex-col gap-1">
          <label for="move-list" class="text-xs font-medium text-slate-600">Daftar</label>
          {#if loadingLists}
            <div class="flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs text-slate-400">Memuat...</div>
          {:else}
            <select
              id="move-list"
              bind:value={selectedListId}
              onchange={() => (selectedPosition = 1)}
              class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {#each activeLists as list (list.id)}
                <option value={list.id}>{list.name}{list.id === currentListId && selectedBoardId === currentBoardId ? ' (sekarang)' : ''}</option>
              {/each}
            </select>
          {/if}
        </div>
        <div class="flex w-20 flex-col gap-1">
          <label for="move-position" class="text-xs font-medium text-slate-600">Posisi</label>
          <select
            id="move-position"
            bind:value={selectedPosition}
            class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
          >
            {#each positionOptions as pos (pos)}
              <option value={pos}>{pos}</option>
            {/each}
          </select>
        </div>
      </div>

      <!-- Move button -->
      <Button
        variant="primary"
        onclick={handleMove}
        disabled={isSamePosition || !selectedListId || loadingLists}
      >
        Pindahkan
      </Button>
    </div>
  </div>
{/if}
