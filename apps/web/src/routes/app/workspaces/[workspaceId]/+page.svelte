<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import Card from '$lib/components/common/Card.svelte';
  import EmptyState from '$lib/components/common/EmptyState.svelte';
  import Badge from '$lib/components/common/Badge.svelte';
  import LoadingState from '$lib/components/common/LoadingState.svelte';
  import ErrorState from '$lib/components/common/ErrorState.svelte';
  import { currentSessionStore } from '$lib/stores/session-store.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import { getAppName } from '$lib/config/env.js';
  import type { SessionPayload, VisibleBoard, VisibleWorkspace } from '$lib/api/auth-api.js';
  import type { WorkspaceStoreState } from '$lib/stores/workspace-store.js';

  let session = $state<SessionPayload | null>(null);
  let workspaceState = $state<WorkspaceStoreState | null>(null);
  let workspaceId = $derived($page.params.workspaceId);

  onMount(() => {
    const unsubSession = currentSessionStore.subscribe((s) => {
      session = s;
    });
    const unsubWs = workspaceStore.subscribe((s) => {
      workspaceState = s;
    });
    return () => {
      unsubSession();
      unsubWs();
    };
  });

  $effect(() => {
    if (!workspaceId) return;
    workspaceStore.selectWorkspace(workspaceId);
    void workspaceStore.ensureBoardsLoaded(workspaceId);
  });

  let currentWorkspace = $derived<VisibleWorkspace | null>(
    session?.visible_workspaces.find((w) => w.id === workspaceId) ?? null,
  );

  let boardsFromSession = $derived<VisibleBoard[]>(
    (session?.visible_boards ?? []).filter((b) => b.workspace_id === workspaceId),
  );

  let loadingBoards = $derived(workspaceState?.loadingWorkspaceId === workspaceId);
  let loadError = $derived(workspaceState?.loadError ?? null);

  async function handleSelectWorkspace(newId: string) {
    workspaceStore.selectWorkspace(newId);
    await goto(`/app/workspaces/${newId}`);
  }

  async function handleOpenBoard(boardId: string) {
    await goto(`/app/workspaces/${workspaceId}/boards/${boardId}`);
  }

  async function handleRetry() {
    if (workspaceId) await workspaceStore.ensureBoardsLoaded(workspaceId);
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
      <div class="mx-auto flex max-w-4xl flex-col gap-6">
        <Card>
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="text-lg font-semibold text-slate-900">{currentWorkspace.name}</h2>
            <Badge tone="brand">{workspaceStrings.roleLabel[currentWorkspace.role]}</Badge>
            <Badge tone="neutral">{workspaceStrings.accessScopeLabel[currentWorkspace.access_scope]}</Badge>
          </div>
          <p class="mt-2 text-sm text-slate-600">
            {workspaceStrings.boardList.title}. Papan yang Anda lihat ditentukan oleh peran dan cakupan akses Anda di ruang kerja ini.
          </p>
        </Card>

        <Card>
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-slate-800">{workspaceStrings.boardList.title}</h3>
          </div>

          {#if loadError}
            <div class="mt-4">
              <ErrorState message={loadError} onRetry={handleRetry} />
            </div>
          {:else if loadingBoards && boardsFromSession.length === 0}
            <LoadingState label="Memuat daftar papan..." />
          {:else if boardsFromSession.length === 0}
            <div class="mt-4">
              <EmptyState
                title={workspaceStrings.boardList.empty}
                body="Anda belum memiliki papan di ruang kerja ini atau belum diberi akses ke papan tertentu."
              />
            </div>
          {:else}
            <ul class="mt-3 divide-y divide-slate-100">
              {#each boardsFromSession as board (board.id)}
                <li>
                  <button
                    type="button"
                    onclick={() => handleOpenBoard(board.id)}
                    class="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-50"
                  >
                    <div class="min-w-0">
                      <p class="truncate text-sm font-medium text-slate-900">{board.name}</p>
                      <p class="mt-0.5 truncate text-xs text-slate-500">
                        {#if board.board_role}
                          {workspaceStrings.roleLabel[board.board_role]}
                        {:else}
                          Mengikuti peran ruang kerja
                        {/if}
                      </p>
                    </div>
                    {#if board.visibility === 'private'}
                      <Badge tone="warning">{workspaceStrings.boardList.privateBadge}</Badge>
                    {:else if board.visibility === 'assigned_only'}
                      <Badge tone="neutral">{workspaceStrings.boardList.assignedBadge}</Badge>
                    {:else}
                      <Badge tone="neutral">{workspaceStrings.boardList.workspaceBadge}</Badge>
                    {/if}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </Card>
      </div>
    </AppShell>
  {/if}
{/if}
