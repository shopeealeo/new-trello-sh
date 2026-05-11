<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import Card from '$lib/components/common/Card.svelte';
  import EmptyState from '$lib/components/common/EmptyState.svelte';
  import Badge from '$lib/components/common/Badge.svelte';
  import Button from '$lib/components/common/Button.svelte';
  import LoadingState from '$lib/components/common/LoadingState.svelte';
  import ErrorState from '$lib/components/common/ErrorState.svelte';
  import Tabs from '$lib/components/common/Tabs.svelte';
  import BoardVisibilityBadge from '$lib/components/board/BoardVisibilityBadge.svelte';
  import CreateBoardModal from '$lib/components/board/CreateBoardModal.svelte';
  import WorkspaceSettingsPanel from '$lib/components/workspace/WorkspaceSettingsPanel.svelte';
  import ActivityTimeline from '$lib/components/activity/ActivityTimeline.svelte';
  import { currentSessionStore } from '$lib/stores/session-store.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import {
    permissionSnapshotStore,
    permissionStore,
  } from '$lib/stores/permission-store.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import {
    ACCESS_SCOPE_LABELS,
    BOARD_ROLE_LABELS,
    WORKSPACE_ROLE_LABELS,
  } from '$lib/permissions/permission-labels.js';
  import { getAppName } from '$lib/config/env.js';
  import type { SessionPayload, VisibleWorkspace } from '$lib/api/auth-api.js';
  import type { BoardSummary } from '$lib/api/board-api.js';

  let session = $state<SessionPayload | null>(null);
  let workspaceId = $derived($page.params.workspaceId);

  let boards = $state<BoardSummary[]>([]);
  let loadingBoards = $state(false);
  let boardsError = $state<string | null>(null);
  let activeTab = $state<'boards' | 'activity' | 'settings'>('boards');
  let createBoardOpen = $state(false);

  onMount(() => {
    const unsubSession = currentSessionStore.subscribe((s) => {
      session = s;
    });
    const unsubBoards = boardStore.subscribe((s) => {
      if (workspaceId && s.byWorkspace[workspaceId]) {
        boards = s.byWorkspace[workspaceId] ?? [];
      }
    });
    return () => {
      unsubSession();
      unsubBoards();
    };
  });

  $effect(() => {
    if (!workspaceId) return;
    workspaceStore.selectWorkspace(workspaceId);
    void loadBoards();
    void permissionStore.load({ workspaceId });
  });

  async function loadBoards() {
    if (!workspaceId) return;
    loadingBoards = true;
    boardsError = null;
    const result = await boardStore.loadBoards(workspaceId);
    if (result) {
      boards = result;
    } else {
      boardsError = 'Gagal memuat daftar papan.';
    }
    loadingBoards = false;
  }

  const permissionSub = $derived(permissionSnapshotStore({ workspaceId }));

  let workspacePermissions = $state<Record<string, boolean>>({});
  $effect(() => {
    const unsub = permissionSub.subscribe((snap) => {
      workspacePermissions = snap.permissions;
    });
    return () => unsub();
  });

  const canCreateBoard = $derived(
    workspacePermissions['workspace.create_board'] === true,
  );

  let currentWorkspace = $derived<VisibleWorkspace | null>(
    session?.visible_workspaces.find((w) => w.id === workspaceId) ?? null,
  );

  async function handleSelectWorkspace(newId: string) {
    workspaceStore.selectWorkspace(newId);
    await goto(`/app/workspaces/${newId}`);
  }

  async function handleOpenBoard(boardId: string) {
    await goto(`/app/workspaces/${workspaceId}/boards/${boardId}`);
  }

  async function handleBoardCreated(boardId: string) {
    if (workspaceId) {
      await loadBoards();
      await goto(`/app/workspaces/${workspaceId}/boards/${boardId}`);
    }
  }

  async function handleWorkspaceDeleted() {
    await goto('/app', { replaceState: true });
  }
</script>

<svelte:head>
  <title>
    {currentWorkspace?.name ?? 'Ruang kerja'} — {getAppName()}
  </title>
</svelte:head>

{#if session}
  {#if !currentWorkspace}
    <AppShell
      user={session.user}
      isMaster={session.is_master_account}
      workspaces={session.visible_workspaces}
      selectedWorkspaceId={workspaceId}
      onSelectWorkspace={handleSelectWorkspace}
      boards={session.visible_boards}
      pageTitle="Ruang kerja"
    >
      <ErrorState
        title="Ruang kerja tidak ditemukan"
        message="Ruang kerja ini tidak tersedia atau Anda tidak memiliki akses."
      />
    </AppShell>
  {:else}
    <AppShell
      user={session.user}
      isMaster={session.is_master_account}
      workspaces={session.visible_workspaces}
      selectedWorkspaceId={currentWorkspace.id}
      onSelectWorkspace={handleSelectWorkspace}
      boards={session.visible_boards}
      pageTitle={currentWorkspace.name}
    >
      <div class="mx-auto flex max-w-5xl flex-col gap-6">
        <Card>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-lg font-semibold text-stone-900">{currentWorkspace.name}</h2>
                <Badge tone="brand">
                  {WORKSPACE_ROLE_LABELS[currentWorkspace.role] ?? currentWorkspace.role}
                </Badge>
                <Badge tone="neutral">
                  {ACCESS_SCOPE_LABELS[currentWorkspace.access_scope] ?? currentWorkspace.access_scope}
                </Badge>
              </div>
              <p class="mt-2 text-sm text-stone-600">
                Pilih papan untuk membuka halaman papan, atau buka tab Pengaturan untuk mengelola anggota, undangan, dan pengaturan ruang kerja.
              </p>
            </div>
            {#if canCreateBoard}
              <Button variant="primary" onclick={() => (createBoardOpen = true)}>
                Buat Papan
              </Button>
            {/if}
          </div>
        </Card>

        <Tabs
          tabs={[
            { id: 'boards', label: 'Papan' },
            { id: 'activity', label: 'Riwayat Aktivitas' },
            { id: 'settings', label: 'Pengaturan' },
          ]}
          active={activeTab}
          onChange={(id) => (activeTab = id as 'boards' | 'activity' | 'settings')}
          ariaLabel="Navigasi ruang kerja"
        />

        {#if activeTab === 'boards'}
          {#if boardsError}
            <ErrorState
              title="Gagal memuat papan"
              message={boardsError}
              onRetry={loadBoards}
            />
          {:else if loadingBoards && boards.length === 0}
            <LoadingState label="Memuat daftar papan..." />
          {:else if boards.length === 0}
            <EmptyState
              title={workspaceStrings.boardList.empty}
              body="Anda belum memiliki papan di ruang kerja ini atau belum diberi akses ke papan tertentu."
            >
              {#if canCreateBoard}
                <Button variant="primary" onclick={() => (createBoardOpen = true)}>
                  Buat Papan
                </Button>
              {/if}
            </EmptyState>
          {:else}
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {#each boards as board (board.id)}
                <button
                  type="button"
                  onclick={() => handleOpenBoard(board.id)}
                  class="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-4 text-left shadow-soft transition-colors hover:border-brand-300 hover:bg-brand-50/40"
                >
                  <div class="flex items-start justify-between gap-2">
                    <h3 class="text-base font-semibold text-stone-900 truncate">
                      {board.name}
                    </h3>
                    <BoardVisibilityBadge visibility={board.visibility} />
                  </div>
                  {#if board.description}
                    <p class="line-clamp-2 text-sm text-stone-600">
                      {board.description}
                    </p>
                  {/if}
                  <div class="mt-1 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                    <span>{board.list_count} daftar</span>
                    <span>{board.card_count} kartu</span>
                    <span>{board.member_count} anggota</span>
                    {#if board.board_role}
                      <Badge tone="neutral">
                        {BOARD_ROLE_LABELS[board.board_role] ?? board.board_role}
                      </Badge>
                    {/if}
                    {#if board.archived_at}
                      <Badge tone="warning">Diarsipkan</Badge>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          {/if}
        {:else if activeTab === 'activity'}
          <ActivityTimeline
            scope={{ kind: 'workspace', workspaceId: currentWorkspace.id }}
            title="Riwayat Aktivitas Ruang Kerja"
          />
        {:else}
          <WorkspaceSettingsPanel
            workspaceId={currentWorkspace.id}
            onDeleted={handleWorkspaceDeleted}
          />
        {/if}
      </div>
    </AppShell>

    <CreateBoardModal
      open={createBoardOpen}
      workspaceId={currentWorkspace.id}
      onClose={() => (createBoardOpen = false)}
      onCreated={handleBoardCreated}
    />
  {/if}
{/if}
