<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import Card from '$lib/components/common/Card.svelte';
  import Badge from '$lib/components/common/Badge.svelte';
  import ErrorState from '$lib/components/common/ErrorState.svelte';
  import { currentSessionStore } from '$lib/stores/session-store.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import { getAppName } from '$lib/config/env.js';
  import type { SessionPayload } from '$lib/api/auth-api.js';

  let session = $state<SessionPayload | null>(null);
  let workspaceId = $derived($page.params.workspaceId);
  let boardId = $derived($page.params.boardId);

  onMount(() => {
    const unsub = currentSessionStore.subscribe((s) => {
      session = s;
    });
    return () => unsub();
  });

  $effect(() => {
    if (workspaceId) workspaceStore.selectWorkspace(workspaceId);
  });

  let currentWorkspace = $derived(
    session?.visible_workspaces.find((w) => w.id === workspaceId) ?? null,
  );

  let currentBoard = $derived(
    session?.visible_boards.find((b) => b.id === boardId) ?? null,
  );

  async function handleSelectWorkspace(newId: string) {
    workspaceStore.selectWorkspace(newId);
    await goto(`/app/workspaces/${newId}`);
  }
</script>

<svelte:head>
  <title>
    {currentBoard?.name ?? 'Papan'} — {getAppName()}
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
    pageTitle={currentBoard?.name ?? 'Papan'}
  >
    <div class="mx-auto flex max-w-4xl flex-col gap-6">
      {#if !currentBoard || !currentWorkspace}
        <ErrorState
          title="Papan tidak dapat dibuka"
          message="Papan tidak tersedia atau Anda tidak memiliki akses."
        />
      {:else}
        <Card>
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="text-lg font-semibold text-slate-900">{currentBoard.name}</h2>
            {#if currentBoard.visibility === 'private'}
              <Badge tone="warning">{workspaceStrings.boardList.privateBadge}</Badge>
            {:else if currentBoard.visibility === 'assigned_only'}
              <Badge tone="neutral">{workspaceStrings.boardList.assignedBadge}</Badge>
            {:else}
              <Badge tone="neutral">{workspaceStrings.boardList.workspaceBadge}</Badge>
            {/if}
            {#if currentBoard.board_role}
              <Badge tone="brand">{workspaceStrings.roleLabel[currentBoard.board_role]}</Badge>
            {/if}
          </div>
          <p class="mt-2 text-sm text-slate-600">
            Ruang kerja: <span class="font-medium text-slate-800">{currentWorkspace.name}</span>
          </p>
        </Card>

        <Card>
          <h3 class="text-sm font-semibold text-slate-800">{workspaceStrings.boardPlaceholder.title}</h3>
          <p class="mt-2 text-sm text-slate-600">{workspaceStrings.boardPlaceholder.body}</p>
        </Card>
      {/if}
    </div>
  </AppShell>
{/if}
