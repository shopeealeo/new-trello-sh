<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import Badge from '$lib/components/common/Badge.svelte';
  import Button from '$lib/components/common/Button.svelte';
  import LoadingState from '$lib/components/common/LoadingState.svelte';
  import ErrorState from '$lib/components/common/ErrorState.svelte';
  import Tabs from '$lib/components/common/Tabs.svelte';
  import BoardVisibilityBadge from '$lib/components/board/BoardVisibilityBadge.svelte';
  import BoardSettingsPanel from '$lib/components/board/BoardSettingsPanel.svelte';
  import EditBoardModal from '$lib/components/board/EditBoardModal.svelte';
  import { currentSessionStore } from '$lib/stores/session-store.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import { kanbanStore } from '$lib/stores/kanban-store.js';
  import { realtimeStore } from '$lib/stores/realtime-store.js';
  import {
    permissionSnapshotStore,
    permissionStore,
  } from '$lib/stores/permission-store.js';
  import KanbanBoard from '$lib/components/kanban/KanbanBoard.svelte';
  import RealtimeStatusBadge from '$lib/components/common/RealtimeStatusBadge.svelte';
  import ActivityTimeline from '$lib/components/activity/ActivityTimeline.svelte';
  import EditCardModal from '$lib/components/kanban/EditCardModal.svelte';
  import CardCommentsPanel from '$lib/components/comments/CardCommentsPanel.svelte';
  import AttachmentPanel from '$lib/components/media/AttachmentPanel.svelte';
  import AttachmentLightbox from '$lib/components/media/AttachmentLightbox.svelte';
  import LabelPicker from '$lib/components/labels/LabelPicker.svelte';
  import LabelBadge from '$lib/components/labels/LabelBadge.svelte';
  import BoardFilterBar from '$lib/components/kanban/BoardFilterBar.svelte';
  import ArchivedItemsPanel from '$lib/components/kanban/ArchivedItemsPanel.svelte';
  import { boardFilterStore, isFilterActive } from '$lib/stores/board-filter-store.js';
  import { BOARD_ROLE_LABELS } from '$lib/permissions/permission-labels.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import { getAppName } from '$lib/config/env.js';
  import type { BoardDetail } from '$lib/api/board-api.js';
  import { listCardLabels, type LabelRow } from '$lib/api/label-api.js';
  import { resolveFullUrl } from '$lib/utils/attachment-url.js';
  import { mediaStore } from '$lib/stores/media-store.js';
  import { get } from 'svelte/store';
  import type { AttachmentItem } from '$lib/api/media-api.js';
  import type { SessionPayload } from '$lib/api/auth-api.js';

  function boardBackgroundStyle(board: BoardDetail): string {
    if (!board.background_type || !board.background_value) return '';
    switch (board.background_type) {
      case 'color':
        return `background-color: ${board.background_value}; min-height: 100%;`;
      case 'gradient':
        return `background: ${board.background_value}; min-height: 100%;`;
      case 'image':
        return `background-image: url(${board.background_value}); background-size: cover; background-position: center; min-height: 100%;`;
      default:
        return '';
    }
  }

  let session = $state<SessionPayload | null>(null);
  let workspaceId = $derived($page.params.workspaceId);
  let boardId = $derived($page.params.boardId);
  let boardDetail = $state<BoardDetail | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let activeTab = $state<'overview' | 'activity' | 'settings'>('overview');
  let editOpen = $state(false);
  let filterOpen = $state(false);
  let archiveOpen = $state(false);
  let focusedCardId = $state<string | null>(null);
  let detailEditOpen = $state(false);
  let labelPickerOpen = $state(false);
  let focusedCardLabels = $state<import('$lib/api/label-api.js').LabelRow[]>([]);
  let coverLightboxItem = $state<AttachmentItem | null>(null);

  // Filter options — dikumpulkan dari snapshot kanban
  let filterLabels = $state<{ id: string; name: string; color: string }[]>([]);
  let filterAssignees = $state<{ id: string; name: string; photo?: string | null }[]>([]);
  let filterActive = $state(false);

  const unsubFilter = isFilterActive.subscribe((v) => (filterActive = v));

  onDestroy(() => {
    unsubFilter();
    boardFilterStore.clearAll();
  });

  const permissionSub = $derived(
    permissionSnapshotStore({ workspaceId, boardId }),
  );

  onMount(() => {
    const unsubSession = currentSessionStore.subscribe((s) => {
      session = s;
    });
    const unsubBoard = boardStore.subscribe((s) => {
      if (boardId) {
        const d = s.detail[boardId];
        if (d) boardDetail = d;
      }
    });

    // Shift+L shortcut: toggle collapse/expand semua list di board aktif.
    // Skip saat user mengetik di input/textarea/contentEditable.
    function handleKeyboard(event: KeyboardEvent) {
      if (event.key !== 'L' || !event.shiftKey) return;
      // Jangan override saat user berada di input/textarea.
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) {
          return;
        }
      }
      event.preventDefault();
      void kanbanStore.toggleAllLists();
    }
    window.addEventListener('keydown', handleKeyboard);

    return () => {
      unsubSession();
      unsubBoard();
      window.removeEventListener('keydown', handleKeyboard);
    };
  });

  async function loadDetail() {
    if (!boardId) return;
    loading = true;
    loadError = null;
    const result = await boardStore.loadBoardDetail(boardId);
    if (result) boardDetail = result;
    else loadError = 'Gagal memuat papan.';
    loading = false;
  }

  $effect(() => {
    if (!boardId) return;
    void loadDetail();
    permissionStore.load({ workspaceId, boardId });
  });

  // Mulai/stop realtime saat boardId berubah. Gunakan onDestroy untuk
  // membersihkan langganan saat user meninggalkan halaman.
  $effect(() => {
    if (!boardId || !workspaceId) return;
    realtimeStore.startBoardRealtime({ workspaceId, boardId });
  });

  onDestroy(() => {
    realtimeStore.stopAll();
  });

  // Kumpulkan label + assignee unik dari snapshot untuk filter options
  $effect(() => {
    const unsub = kanbanStore.subscribe((s) => {
      if (!s.snapshot) return;
      const labelMap = new Map<string, { id: string; name: string; color: string }>();
      const assigneeMap = new Map<string, { id: string; name: string; photo?: string | null }>();
      for (const list of s.snapshot.lists) {
        for (const card of list.cards) {
          for (const label of card.labels ?? []) {
            if (!labelMap.has(label.id)) labelMap.set(label.id, label);
          }
          if (card.created_by && !assigneeMap.has(card.created_by)) {
            assigneeMap.set(card.created_by, {
              id: card.created_by,
              name: card.created_by_name ?? card.created_by,
              photo: card.created_by_photo ?? null,
            });
          }
        }
      }
      filterLabels = [...labelMap.values()];
      filterAssignees = [...assigneeMap.values()];
    });
    return () => unsub();
  });

  // Reset filter saat board berubah
  $effect(() => {
    if (boardId) boardFilterStore.clearAll();
  });

  // Handle deep link ?card=<id> — cari kartu di kanban snapshot dan buka
  // modal detail jika ditemukan.
  $effect(() => {
    const param = $page.url.searchParams.get('card');
    focusedCardId = param ?? null;
  });

  let focusedCard = $state<import('$lib/api/board-api.js').KanbanCardRow | null>(null);

  $effect(() => {
    const id = focusedCardId;
    if (!id) {
      focusedCard = null;
      focusedCardLabels = [];
      return;
    }
    // Load labels for focused card
    void listCardLabels(id).then((labels) => {
      focusedCardLabels = labels;
    }).catch(() => {
      focusedCardLabels = [];
    });
    const unsub = kanbanStore.subscribe((snap) => {
      const s = snap.snapshot;
      if (!s) {
        focusedCard = null;
        return;
      }
      for (const l of s.lists) {
        const match = l.cards.find((c) => c.id === id);
        if (match) {
          focusedCard = match;
          return;
        }
      }
      focusedCard = null;
    });
    return () => unsub();
  });

  let permissions = $state<Record<string, boolean>>({});
  $effect(() => {
    const unsub = permissionSub.subscribe((snap) => {
      permissions = snap.permissions;
    });
    return () => unsub();
  });

  const canUpdate = $derived(permissions['board.update'] === true);
  const canView = $derived(permissions['board.view'] === true);

  // Board lain di workspace yang sama (untuk fitur pindah kartu ke papan lain)
  const otherBoards = $derived(
    (session?.visible_boards ?? [])
      .filter((b) => b.id !== boardId)
      .map((b) => ({ id: b.id, name: b.name })),
  );

  // Kanban-specific permissions
  const canCreateList = $derived(permissions['list.create'] === true);
  const canUpdateList = $derived(permissions['list.update'] === true);
  const canMoveList = $derived(permissions['list.move'] === true);
  const canArchiveList = $derived(permissions['list.archive'] === true);
  const canDeleteList = $derived(permissions['list.delete'] === true);
  const canTogglePreference = $derived(
    permissions['list.preference.update_own'] === true,
  );
  const canCreateCard = $derived(permissions['card.create'] === true);
  const canUpdateCard = $derived(permissions['card.update'] === true);
  const canMoveCard = $derived(permissions['card.move'] === true);
  const canArchiveCard = $derived(permissions['card.archive'] === true);
  const canDeleteCard = $derived(permissions['card.delete'] === true);

  async function handleSelectWorkspace(newId: string) {
    workspaceStore.selectWorkspace(newId);
    await goto(`/app/workspaces/${newId}`);
  }

  async function handleBoardDeleted() {
    kanbanStore.reset();
    if (workspaceId) {
      await goto(`/app/workspaces/${workspaceId}`, { replaceState: true });
    }
  }

  async function openCardDetail(cardId: string) {
    const url = new URL($page.url);
    url.searchParams.set('card', cardId);
    await goto(`${url.pathname}?${url.searchParams.toString()}`, {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  }

  async function closeCardDetail() {
    const url = new URL($page.url);
    url.searchParams.delete('card');
    detailEditOpen = false;
    labelPickerOpen = false;
    focusedCardLabels = [];
    await goto(
      `${url.pathname}${url.searchParams.size > 0 ? `?${url.searchParams.toString()}` : ''}`,
      {
        replaceState: true,
        noScroll: true,
        keepFocus: true,
      },
    );
  }
</script>

<svelte:head>
  <title>
    {boardDetail?.name ?? 'Papan'} — {getAppName()}
  </title>
</svelte:head>

{#if session}
  <AppShell
    user={session.user}
    isMaster={session.is_master_account}
    workspaces={session.visible_workspaces}
    selectedWorkspaceId={workspaceId}
    onSelectWorkspace={handleSelectWorkspace}
    boards={session.visible_boards}
    activeBoardId={boardId}
    pageTitle={boardDetail?.name ?? 'Papan'}
  >
    <div class="flex w-full flex-col overflow-hidden bg-stone-50/80" style={boardDetail ? boardBackgroundStyle(boardDetail) : ''}>
      {#if loading}
        <LoadingState label="Memuat papan..." />
      {:else if loadError || !boardDetail}
        <ErrorState
          title="Papan tidak dapat dibuka"
          message={loadError ?? 'Papan tidak tersedia atau Anda tidak memiliki akses.'}
          onRetry={loadDetail}
        />
      {:else}
        <!-- Sticky header on mobile -->
        <div class="sticky top-12 z-[5] bg-white/95 backdrop-blur md:static md:bg-transparent md:backdrop-blur-none">
        <!-- Compact board header — nama + icon ⚙️ + filter -->
        <div class="flex items-center justify-between gap-2 px-1 py-1">
          <div class="flex min-w-0 items-center gap-1.5">
            <h2 class="truncate text-sm font-semibold text-stone-900 md:text-lg">{boardDetail.name}</h2>
            <span class="hidden md:inline-flex"><BoardVisibilityBadge visibility={boardDetail.visibility} /></span>
            {#if boardDetail.archived_at}
              <Badge tone="warning">Diarsipkan</Badge>
            {/if}
            <span class="hidden md:inline-flex">
              {#if boardDetail.board_role}
                <Badge tone="brand">
                  {BOARD_ROLE_LABELS[boardDetail.board_role] ?? boardDetail.board_role}
                </Badge>
              {/if}
            </span>
            {#if canUpdate}
              <button
                type="button"
                onclick={() => (editOpen = true)}
                class="flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-600"
                aria-label="Pengaturan papan"
                title="Pengaturan papan"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="10" cy="10" r="2.5" />
                  <path d="M10 3v1.5M10 15.5V17M3 10h1.5M15.5 10H17M5.05 5.05l1.06 1.06M13.89 13.89l1.06 1.06M5.05 14.95l1.06-1.06M13.89 6.11l1.06-1.06" />
                </svg>
              </button>
            {/if}
            <button
              type="button"
              onclick={() => (archiveOpen = true)}
              class="hidden md:flex h-7 items-center gap-1 rounded-md px-2 text-xs text-stone-500 hover:bg-stone-100 hover:text-stone-700"
              aria-label="Buka arsip"
              title="Arsip kartu dan daftar"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h14M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6M8 6V4h4v2" />
              </svg>
              Arsip
            </button>
            <span class="hidden md:inline-flex"><RealtimeStatusBadge /></span>
          </div>
          <!-- Filter button + panel -->
          <div class="relative flex items-center gap-1.5">
            {#if filterActive}
              <button
                type="button"
                onclick={() => boardFilterStore.clearAll()}
                class="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-500 hover:bg-stone-50 hover:text-stone-700"
                aria-label="Hapus semua filter"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3 w-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M5 5l10 10M15 5l-10 10" />
                </svg>
                Hapus filter
              </button>
            {/if}
            <button
              type="button"
              onclick={() => (filterOpen = !filterOpen)}
              class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors {filterActive ? 'border-brand-400 bg-brand-50 text-brand-700 ring-1 ring-brand-300' : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:bg-stone-50'}"
              aria-label="Filter kartu"
              aria-pressed={filterOpen}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 5h14M6 10h8M9 15h2" />
              </svg>
              Filter
              {#if filterActive}
                <span class="flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-[9px] font-bold text-white" aria-label="Filter aktif">●</span>
              {/if}
            </button>
            {#if filterOpen}
              <BoardFilterBar
                labels={filterLabels}
                assignees={filterAssignees}
                onClose={() => (filterOpen = false)}
              />
            {/if}
          </div>
        </div>

        <Tabs
          tabs={[
            { id: 'overview', label: 'Ringkasan', disabled: !canView },
            { id: 'activity', label: 'Riwayat Aktivitas', disabled: !canView },
            { id: 'settings', label: 'Pengaturan' },
          ]}
          active={activeTab}
          onChange={(id) => (activeTab = id as 'overview' | 'activity' | 'settings')}
          ariaLabel="Navigasi papan"
        />
        </div><!-- end sticky header -->

        {#if activeTab === 'overview'}
          <KanbanBoard
            boardId={boardDetail.id}
            canCreateList={canCreateList}
            canUpdateList={canUpdateList}
            canArchiveList={canArchiveList}
            canDeleteList={canDeleteList}
            canMoveList={canMoveList}
            canTogglePreference={canTogglePreference}
            canCreateCard={canCreateCard}
            canUpdateCard={canUpdateCard}
            canArchiveCard={canArchiveCard}
            canDeleteCard={canDeleteCard}
            canMoveCard={canMoveCard}
            onOpenCard={openCardDetail}
            otherBoards={otherBoards}
          />
        {:else if activeTab === 'activity'}
          <ActivityTimeline
            scope={{ kind: 'board', boardId: boardDetail.id }}
            title="Riwayat Aktivitas Papan"
          />
        {:else}
          <BoardSettingsPanel
            boardId={boardDetail.id}
            workspaceId={boardDetail.workspace_id}
            isMaster={session?.is_master_account ?? false}
            onDeleted={handleBoardDeleted}
          />
        {/if}

        <EditBoardModal
          open={editOpen}
          board={boardDetail}
          onClose={() => (editOpen = false)}
          onSaved={() => loadDetail()}
        />

        {#if archiveOpen}
          <ArchivedItemsPanel
            boardId={boardDetail.id}
            onClose={() => (archiveOpen = false)}
          />
        {/if}

        <!-- Card detail centered modal (Trello-style) -->
        {#if focusedCardId && focusedCard && session}
          <div class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-2 pb-8 pt-12 md:px-0 md:pt-14">
            <button
              type="button"
              class="fixed inset-0 h-full w-full bg-stone-900/50"
              aria-label="Tutup detail kartu"
              tabindex="-1"
              onclick={closeCardDetail}
            ></button>
            <div
              class="relative z-10 flex w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-stone-900/5 md:max-w-3xl"
              role="dialog"
              aria-modal="true"
              aria-label="Detail kartu: {focusedCard.title}"
            >
              <!-- Sticky cover image banner (jika ada) -->
              {#if focusedCard.cover}
                <button
                  type="button"
                  class="relative block h-48 w-full cursor-zoom-in overflow-hidden bg-stone-950 md:h-56"
                  onclick={() => {
                    if (!focusedCard?.cover) return;
                    const cid = focusedCard.id;
                    const coverId = focusedCard.cover.attachment_id;
                    const state = get(mediaStore);
                    const items = state.byCard[cid]?.items ?? [];
                    const found = items.find((a) => a.id === coverId);
                    if (found) coverLightboxItem = found;
                  }}
                  aria-label="Pratinjau cover kartu"
                >
                  <img
                    src={resolveFullUrl(focusedCard.cover)}
                    alt=""
                    class="h-full w-full object-contain"
                  />
                </button>
              {/if}
              <!-- Header -->
              <header class="flex items-start justify-between gap-3 px-5 pb-3 pt-5 md:px-6 md:pt-6">
                <div class="min-w-0 flex-1">
                  <h3 class="text-lg font-semibold text-stone-900 md:text-xl">{focusedCard.title}</h3>
                  <div class="mt-1.5 flex flex-wrap items-center gap-2">
                    {#if focusedCard.priority}
                      <Badge tone="brand">
                        {focusedCard.priority === 'low'
                          ? 'Prioritas rendah'
                          : focusedCard.priority === 'normal'
                            ? 'Prioritas normal'
                            : focusedCard.priority === 'high'
                              ? 'Prioritas tinggi'
                              : 'Prioritas mendesak'}
                      </Badge>
                    {/if}
                    {#if focusedCard.due_at}
                      <Badge tone="neutral">
                        Tenggat {new Date(focusedCard.due_at).toLocaleDateString('id-ID')}
                      </Badge>
                    {/if}
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  {#if canUpdateCard}
                    <Button size="sm" variant="ghost" onclick={() => (detailEditOpen = true)}>
                      Ubah
                    </Button>
                  {/if}
                  <button
                    type="button"
                    onclick={closeCardDetail}
                    class="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-600"
                    aria-label="Tutup detail kartu"
                  >
                    <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
                      <path d="M5 5l10 10M15 5l-10 10" />
                    </svg>
                  </button>
                </div>
              </header>
              <!-- Body (scrollable) -->
              <div class="flex flex-col gap-5 overflow-y-auto px-5 pb-5 md:px-6 md:pb-6" style="max-height: calc(100vh - 10rem);">
                <!-- Labels section -->
                <div class="flex flex-col gap-2">
                  <div class="flex items-center gap-2">
                    <h4 class="text-xs font-medium uppercase tracking-wide text-stone-500">Label</h4>
                    <button
                      type="button"
                      onclick={() => (labelPickerOpen = !labelPickerOpen)}
                      class="flex h-6 items-center gap-1 rounded-md bg-stone-100 px-2 text-xs text-stone-600 hover:bg-stone-200"
                    >
                      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3 w-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                        <path d="M10 4v12M4 10h12" />
                      </svg>
                      Kelola
                    </button>
                  </div>
                  {#if focusedCardLabels.length > 0}
                    <div class="flex flex-wrap gap-1.5">
                      {#each focusedCardLabels as label (label.id)}
                        <LabelBadge name={label.name} color={label.color} />
                      {/each}
                    </div>
                  {/if}
                  {#if labelPickerOpen && boardDetail}
                    <div class="rounded-lg border border-stone-200 bg-white p-3 shadow-sm">
                      <LabelPicker
                        boardId={boardDetail.id}
                        workspaceId={boardDetail.workspace_id}
                        cardId={focusedCard.id}
                        onClose={() => {
                          labelPickerOpen = false;
                          const cid = focusedCardId;
                          if (cid) {
                            void listCardLabels(cid).then((labels) => {
                              focusedCardLabels = labels;
                            });
                          }
                        }}
                      />
                    </div>
                  {/if}
                </div>
                <!-- Description -->
                {#if focusedCard.description}
                  <p class="whitespace-pre-wrap text-sm leading-relaxed text-stone-600">
                    {focusedCard.description}
                  </p>
                {:else}
                  <p class="text-sm text-stone-400 italic">
                    Belum ada deskripsi.
                  </p>
                {/if}
                <!-- Attachments -->
                <AttachmentPanel
                  cardId={focusedCard.id}
                  currentUserId={session.user.id}
                  coverAttachmentId={focusedCard.cover_attachment_id ?? null}
                  onSetAsCover={async (attachment) => {
                    if (!focusedCard) return;
                    await kanbanStore.updateCard(focusedCard.id, {
                      cover_attachment_id: attachment.id,
                    });
                  }}
                />
                <!-- Comments -->
                <CardCommentsPanel
                  cardId={focusedCard.id}
                  currentUserId={session.user.id}
                />
              </div>
            </div>
          </div>
          <!-- Cover lightbox (di atas modal) -->
          <AttachmentLightbox
            open={coverLightboxItem !== null}
            attachment={coverLightboxItem}
            onClose={() => (coverLightboxItem = null)}
          />
        {/if}

        {#if focusedCardId && focusedCard}
          <EditCardModal
            open={detailEditOpen}
            card={focusedCard}
            onClose={() => (detailEditOpen = false)}
            onSave={async (patch) => {
              if (!focusedCard) return;
              await kanbanStore.updateCard(focusedCard.id, patch);
              detailEditOpen = false;
            }}
          />
        {/if}
      {/if}
    </div>
  </AppShell>
{/if}
