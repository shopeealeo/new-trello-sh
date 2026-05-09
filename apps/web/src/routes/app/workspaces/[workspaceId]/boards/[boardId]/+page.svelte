<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import Card from '$lib/components/common/Card.svelte';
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
  import {
    permissionSnapshotStore,
    permissionStore,
  } from '$lib/stores/permission-store.js';
  import { BOARD_ROLE_LABELS } from '$lib/permissions/permission-labels.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import { getAppName } from '$lib/config/env.js';
  import type { BoardDetail } from '$lib/api/board-api.js';
  import type { SessionPayload } from '$lib/api/auth-api.js';

  let session = $state<SessionPayload | null>(null);
  let workspaceId = $derived($page.params.workspaceId);
  let boardId = $derived($page.params.boardId);
  let boardDetail = $state<BoardDetail | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let activeTab = $state<'overview' | 'settings'>('overview');
  let editOpen = $state(false);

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
    return () => {
      unsubSession();
      unsubBoard();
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

  $effect(() => {
    if (workspaceId) workspaceStore.selectWorkspace(workspaceId);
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

  async function handleSelectWorkspace(newId: string) {
    workspaceStore.selectWorkspace(newId);
    await goto(`/app/workspaces/${newId}`);
  }

  async function handleBoardDeleted() {
    if (workspaceId) {
      await goto(`/app/workspaces/${workspaceId}`, { replaceState: true });
    }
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
    <div class="mx-auto flex max-w-5xl flex-col gap-6">
      {#if loading}
        <LoadingState label="Memuat papan..." />
      {:else if loadError || !boardDetail}
        <ErrorState
          title="Papan tidak dapat dibuka"
          message={loadError ?? 'Papan tidak tersedia atau Anda tidak memiliki akses.'}
          onRetry={loadDetail}
        />
      {:else}
        <Card>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-lg font-semibold text-slate-900">{boardDetail.name}</h2>
                <BoardVisibilityBadge visibility={boardDetail.visibility} />
                {#if boardDetail.archived_at}
                  <Badge tone="warning">Diarsipkan</Badge>
                {/if}
                {#if boardDetail.board_role}
                  <Badge tone="brand">
                    {BOARD_ROLE_LABELS[boardDetail.board_role] ?? boardDetail.board_role}
                  </Badge>
                {/if}
              </div>
              {#if boardDetail.description}
                <p class="mt-2 text-sm text-slate-600">{boardDetail.description}</p>
              {/if}
            </div>
            {#if canUpdate}
              <Button variant="secondary" onclick={() => (editOpen = true)}>
                Ubah Papan
              </Button>
            {/if}
          </div>
        </Card>

        <Tabs
          tabs={[
            { id: 'overview', label: 'Ringkasan', disabled: !canView },
            { id: 'settings', label: 'Pengaturan' },
          ]}
          active={activeTab}
          onChange={(id) => (activeTab = id as 'overview' | 'settings')}
          ariaLabel="Navigasi papan"
        />

        {#if activeTab === 'overview'}
          <Card>
            <h3 class="text-sm font-semibold text-slate-800">{workspaceStrings.boardPlaceholder.title}</h3>
            <p class="mt-2 text-sm text-slate-600">
              {workspaceStrings.boardPlaceholder.body}
            </p>
            <p class="mt-3 text-xs text-slate-500">
              Kanban akan tersedia pada tahap berikutnya.
            </p>
          </Card>
        {:else}
          <BoardSettingsPanel
            boardId={boardDetail.id}
            workspaceId={boardDetail.workspace_id}
            onDeleted={handleBoardDeleted}
          />
        {/if}

        <EditBoardModal
          open={editOpen}
          board={boardDetail}
          onClose={() => (editOpen = false)}
          onSaved={() => loadDetail()}
        />
      {/if}
    </div>
  </AppShell>
{/if}
