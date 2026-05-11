<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '$lib/components/common/Button.svelte';
  import LoadingState from '$lib/components/common/LoadingState.svelte';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { kanbanStore } from '$lib/stores/kanban-store.js';
  import { createMutationId } from '$lib/api/client.js';
  import {
    getArchivedLists,
    getArchivedCards,
    restoreList,
    restoreCard,
    deleteList,
    deleteCard,
    type ArchivedListRow,
    type ArchivedCardRow,
  } from '$lib/api/board-api.js';

  interface Props {
    boardId: string;
    onClose: () => void;
  }

  let { boardId, onClose }: Props = $props();

  type Tab = 'cards' | 'lists';
  let activeTab = $state<Tab>('cards');
  let loadingCards = $state(false);
  let loadingLists = $state(false);
  let archivedCards = $state<ArchivedCardRow[]>([]);
  let archivedLists = $state<ArchivedListRow[]>([]);
  let busyIds = $state(new Set<string>());

  async function loadCards() {
    loadingCards = true;
    try {
      const res = await getArchivedCards(boardId);
      archivedCards = res.cards;
    } catch {
      toastStore.error('Gagal memuat kartu diarsipkan.');
    } finally {
      loadingCards = false;
    }
  }

  async function loadLists() {
    loadingLists = true;
    try {
      const res = await getArchivedLists(boardId);
      archivedLists = res.lists;
    } catch {
      toastStore.error('Gagal memuat daftar diarsipkan.');
    } finally {
      loadingLists = false;
    }
  }

  onMount(() => {
    void loadCards();
    void loadLists();
  });

  async function handleRestoreCard(card: ArchivedCardRow) {
    busyIds = new Set([...busyIds, card.id]);
    try {
      await kanbanStore.restoreCard(card.id, card.server_revision);
      archivedCards = archivedCards.filter((c) => c.id !== card.id);
      await kanbanStore.refetch();
    } catch {
      toastStore.error('Gagal memulihkan kartu.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== card.id));
    }
  }

  async function handleDeleteCard(card: ArchivedCardRow) {
    busyIds = new Set([...busyIds, card.id]);
    try {
      await deleteCard(card.id, createMutationId(), card.server_revision);
      archivedCards = archivedCards.filter((c) => c.id !== card.id);
      toastStore.success('Kartu dihapus permanen.');
    } catch {
      toastStore.error('Gagal menghapus kartu.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== card.id));
    }
  }

  async function handleRestoreList(list: ArchivedListRow) {
    busyIds = new Set([...busyIds, list.id]);
    try {
      await kanbanStore.restoreList(list.id, list.server_revision);
      archivedLists = archivedLists.filter((l) => l.id !== list.id);
      await kanbanStore.refetch();
    } catch {
      toastStore.error('Gagal memulihkan daftar.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== list.id));
    }
  }

  async function handleDeleteList(list: ArchivedListRow) {
    busyIds = new Set([...busyIds, list.id]);
    try {
      await deleteList(list.id, createMutationId(), list.server_revision);
      archivedLists = archivedLists.filter((l) => l.id !== list.id);
      toastStore.success('Daftar dihapus permanen.');
    } catch {
      toastStore.error('Gagal menghapus daftar.');
    } finally {
      busyIds = new Set([...busyIds].filter((id) => id !== list.id));
    }
  }

  function formatDate(ts: number): string {
    return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }
</script>

<!-- Backdrop -->
<div class="fixed inset-0 z-50 bg-stone-900/40" aria-hidden="true" onclick={onClose}></div>

<!-- Panel -->
<div
  role="dialog"
  aria-modal="true"
  aria-label="Arsip"
  class="fixed right-0 top-0 z-50 flex h-full w-full max-w-sm flex-col bg-white shadow-2xl"
>
  <!-- Header -->
  <div class="flex shrink-0 items-center justify-between border-b border-stone-100 px-4 py-3">
    <h2 class="text-base font-semibold text-stone-900">Arsip</h2>
    <button
      type="button"
      onclick={onClose}
      class="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-600"
      aria-label="Tutup arsip"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M5 5l10 10M15 5l-10 10" />
      </svg>
    </button>
  </div>

  <!-- Tabs -->
  <div class="flex shrink-0 border-b border-stone-100">
    <button
      type="button"
      onclick={() => (activeTab = 'cards')}
      class="flex-1 py-2.5 text-sm font-medium transition-colors {activeTab === 'cards' ? 'border-b-2 border-brand-500 text-brand-700' : 'text-stone-500 hover:text-stone-700'}"
    >
      Kartu {archivedCards.length > 0 ? `(${archivedCards.length})` : ''}
    </button>
    <button
      type="button"
      onclick={() => (activeTab = 'lists')}
      class="flex-1 py-2.5 text-sm font-medium transition-colors {activeTab === 'lists' ? 'border-b-2 border-brand-500 text-brand-700' : 'text-stone-500 hover:text-stone-700'}"
    >
      Daftar {archivedLists.length > 0 ? `(${archivedLists.length})` : ''}
    </button>
  </div>

  <!-- Content -->
  <div class="flex-1 overflow-y-auto p-3">
    {#if activeTab === 'cards'}
      {#if loadingCards}
        <LoadingState label="Memuat kartu diarsipkan..." />
      {:else if archivedCards.length === 0}
        <div class="flex flex-col items-center gap-2 py-12 text-center">
          <svg aria-hidden="true" viewBox="0 0 24 24" class="h-10 w-10 text-stone-300" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 7H4a1 1 0 00-1 1v1a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1zM5 10v8a1 1 0 001 1h12a1 1 0 001-1v-8" />
            <path d="M10 14h4" />
          </svg>
          <p class="text-sm text-stone-500">Tidak ada kartu diarsipkan.</p>
        </div>
      {:else}
        <div class="flex flex-col gap-2">
          {#each archivedCards as card (card.id)}
            {@const busy = busyIds.has(card.id)}
            <div class="rounded-lg border border-stone-200 bg-white p-3 shadow-sm">
              <p class="text-sm font-medium text-stone-800">{card.title}</p>
              {#if card.list_name}
                <p class="mt-0.5 text-xs text-stone-400">Daftar: {card.list_name}</p>
              {/if}
              <p class="mt-0.5 text-xs text-stone-400">Diarsipkan {formatDate(card.archived_at)}</p>
              <div class="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onclick={() => handleRestoreCard(card)}>
                  {busy ? 'Memulihkan...' : 'Pulihkan'}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onclick={() => handleDeleteCard(card)}>
                  <span class="text-rose-600">Hapus</span>
                </Button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

    {:else}
      {#if loadingLists}
        <LoadingState label="Memuat daftar diarsipkan..." />
      {:else if archivedLists.length === 0}
        <div class="flex flex-col items-center gap-2 py-12 text-center">
          <svg aria-hidden="true" viewBox="0 0 24 24" class="h-10 w-10 text-stone-300" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 7H4a1 1 0 00-1 1v1a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1zM5 10v8a1 1 0 001 1h12a1 1 0 001-1v-8" />
            <path d="M10 14h4" />
          </svg>
          <p class="text-sm text-stone-500">Tidak ada daftar diarsipkan.</p>
        </div>
      {:else}
        <div class="flex flex-col gap-2">
          {#each archivedLists as list (list.id)}
            {@const busy = busyIds.has(list.id)}
            <div class="rounded-lg border border-stone-200 bg-white p-3 shadow-sm">
              <p class="text-sm font-medium text-stone-800">{list.name}</p>
              <p class="mt-0.5 text-xs text-stone-400">{list.card_count} kartu · Diarsipkan {formatDate(list.archived_at)}</p>
              <div class="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" disabled={busy} onclick={() => handleRestoreList(list)}>
                  {busy ? 'Memulihkan...' : 'Pulihkan'}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onclick={() => handleDeleteList(list)}>
                  <span class="text-rose-600">Hapus</span>
                </Button>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
</div>
