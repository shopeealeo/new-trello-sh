<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import EmptyState from '$lib/components/common/EmptyState.svelte';
  import Card from '$lib/components/common/Card.svelte';
  import Button from '$lib/components/common/Button.svelte';
  import Badge from '$lib/components/common/Badge.svelte';
  import CreateWorkspaceModal from '$lib/components/workspace/CreateWorkspaceModal.svelte';
  import { currentSessionStore } from '$lib/stores/session-store.js';
  import { workspaceStore, selectedWorkspaceStore } from '$lib/stores/workspace-store.js';
  import { workspaceStrings } from '$lib/i18n/workspace.js';
  import { getAppName } from '$lib/config/env.js';
  import type { SessionPayload } from '$lib/api/auth-api.js';

  let session = $state<SessionPayload | null>(null);
  let selectedWorkspaceId = $state<string | null>(null);
  let createOpen = $state(false);

  onMount(() => {
    const unsubSession = currentSessionStore.subscribe((s) => {
      session = s;
    });
    const unsubSelected = selectedWorkspaceStore.subscribe((ws) => {
      selectedWorkspaceId = ws?.id ?? null;
    });
    return () => {
      unsubSession();
      unsubSelected();
    };
  });

  async function handleSelectWorkspace(workspaceId: string) {
    workspaceStore.selectWorkspace(workspaceId);
    await goto(`/app/workspaces/${workspaceId}`);
  }

  async function handleWorkspaceCreated(workspaceId: string) {
    workspaceStore.selectWorkspace(workspaceId);
    await goto(`/app/workspaces/${workspaceId}`);
  }
</script>

<svelte:head>
  <title>Dasbor — {getAppName()}</title>
</svelte:head>

{#if session}
  <AppShell
    user={session.user}
    isMaster={session.is_master_account}
    workspaces={session.visible_workspaces}
    selectedWorkspaceId={selectedWorkspaceId}
    onSelectWorkspace={handleSelectWorkspace}
    boards={session.visible_boards}
    pageTitle="Dasbor"
  >
    <div class="mx-auto flex max-w-4xl flex-col gap-6">
      <Card>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <h2 class="text-lg font-semibold text-stone-900">
              {workspaceStrings.dashboard.welcome(session.user.display_name ?? session.user.email)}
            </h2>
            <p class="mt-2 text-sm text-stone-600">
              {#if session.visible_workspaces.length > 0}
                {workspaceStrings.dashboard.pickWorkspace}
              {:else if session.is_master_account}
                {workspaceStrings.dashboard.noWorkspacesBodyMaster}
              {:else}
                {workspaceStrings.dashboard.noWorkspacesBodyGuest}
              {/if}
            </p>
            {#if session.pending_invitations.workspace + session.pending_invitations.board > 0}
              <p class="mt-3 text-xs text-stone-500">
                Masih ada
                <Badge tone="brand">
                  {session.pending_invitations.workspace + session.pending_invitations.board} undangan tertunda
                </Badge>
                untuk email Anda.
              </p>
            {/if}
          </div>
          {#if session.can_create_workspace}
            <Button variant="primary" onclick={() => (createOpen = true)}>
              Buat Ruang Kerja
            </Button>
          {/if}
        </div>
      </Card>

      {#if session.visible_workspaces.length === 0}
        <EmptyState
          title={workspaceStrings.dashboard.noWorkspacesTitle}
          body={session.is_master_account
            ? 'Klik "Buat Ruang Kerja" untuk memulai.'
            : workspaceStrings.dashboard.noWorkspacesBodyGuest}
        >
          {#if session.can_create_workspace}
            <Button variant="primary" onclick={() => (createOpen = true)}>
              Buat Ruang Kerja
            </Button>
          {/if}
        </EmptyState>
      {:else}
        <Card>
          <h3 class="text-sm font-semibold text-stone-800">Ruang Kerja Anda</h3>
          <ul class="mt-3 divide-y divide-stone-100">
            {#each session.visible_workspaces as ws (ws.id)}
              <li>
                <button
                  type="button"
                  onclick={() => handleSelectWorkspace(ws.id)}
                  class="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-stone-50"
                >
                  <div class="min-w-0">
                    <p class="truncate text-sm font-medium text-stone-900">{ws.name}</p>
                    <p class="mt-0.5 truncate text-xs text-stone-500">
                      {workspaceStrings.roleLabel[ws.role]} · {workspaceStrings.accessScopeLabel[ws.access_scope]}
                    </p>
                  </div>
                  <span class="text-xs text-brand-700">Buka</span>
                </button>
              </li>
            {/each}
          </ul>
        </Card>
      {/if}
    </div>
  </AppShell>

  <CreateWorkspaceModal
    open={createOpen}
    onClose={() => (createOpen = false)}
    onCreated={handleWorkspaceCreated}
  />
{/if}
