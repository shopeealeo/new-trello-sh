<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import WorkspaceSwitcher from './WorkspaceSwitcher.svelte';
  import BoardList from './BoardList.svelte';
  import type { VisibleBoard, VisibleWorkspace } from '../../api/auth-api.js';

  interface Props {
    workspaces: VisibleWorkspace[];
    selectedWorkspaceId: string | null;
    onSelectWorkspace: (workspaceId: string) => void;
    boards: VisibleBoard[];
    activeBoardId?: string | null;
    mobileOpen?: boolean;
    onMobileClose?: () => void;
  }
  let {
    workspaces,
    selectedWorkspaceId,
    onSelectWorkspace,
    boards,
    activeBoardId = null,
    mobileOpen = false,
    onMobileClose,
  }: Props = $props();

  function handleOverlayClick() {
    onMobileClose?.();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && mobileOpen) {
      event.preventDefault();
      onMobileClose?.();
    }
  }

  onMount(() => {
    document.addEventListener('keydown', handleKeydown);
  });
  onDestroy(() => {
    document.removeEventListener('keydown', handleKeydown);
  });

  function handleBoardNavigation(workspaceId: string) {
    onSelectWorkspace(workspaceId);
    onMobileClose?.();
  }
</script>

<!-- Desktop sidebar -->
<aside class="hidden min-h-screen w-72 shrink-0 border-r border-slate-200 bg-white md:flex md:flex-col">
  <div class="flex h-14 items-center border-b border-slate-200 px-4">
    <span class="text-base font-semibold text-slate-900">New Trello</span>
  </div>
  <div class="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
    <WorkspaceSwitcher
      {workspaces}
      {selectedWorkspaceId}
      onSelect={onSelectWorkspace}
    />
    <BoardList
      {boards}
      workspaceId={selectedWorkspaceId}
      {activeBoardId}
    />
  </div>
</aside>

<!-- Mobile sidebar overlay -->
{#if mobileOpen}
  <div class="fixed inset-0 z-40 md:hidden">
    <button
      type="button"
      class="absolute inset-0 h-full w-full bg-slate-900/40"
      aria-label="Tutup menu navigasi"
      tabindex="-1"
      onclick={handleOverlayClick}
    ></button>
    <aside class="relative z-50 flex h-full w-72 max-w-[80vw] flex-col bg-white shadow-xl">
      <div class="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <span class="text-base font-semibold text-slate-900">New Trello</span>
        <button
          type="button"
          onclick={handleOverlayClick}
          class="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Tutup menu"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <path d="M5 5l10 10M15 5l-10 10" />
          </svg>
        </button>
      </div>
      <div class="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        <WorkspaceSwitcher
          {workspaces}
          {selectedWorkspaceId}
          onSelect={handleBoardNavigation}
        />
        <BoardList
          {boards}
          workspaceId={selectedWorkspaceId}
          {activeBoardId}
        />
      </div>
    </aside>
  </div>
{/if}
