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
    collapsed?: boolean;
    onToggleCollapse?: () => void;
  }
  let {
    workspaces,
    selectedWorkspaceId,
    onSelectWorkspace,
    boards,
    activeBoardId = null,
    mobileOpen = false,
    onMobileClose,
    collapsed = false,
    onToggleCollapse,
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

<!-- Desktop sidebar — collapsible -->
{#if !collapsed}
  <aside class="hidden min-h-screen w-64 shrink-0 border-r border-stone-200/80 bg-white md:flex md:flex-col">
    <div class="flex h-14 items-center justify-between border-b border-stone-200/80 px-3">
      <span class="text-sm font-semibold tracking-tight text-stone-800">New Trello</span>
      <button
        type="button"
        onclick={onToggleCollapse}
        class="flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-600"
        aria-label="Sembunyikan panel navigasi"
        title="Sembunyikan panel navigasi"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 4l-6 6 6 6" />
        </svg>
      </button>
    </div>
    <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-2.5 py-3">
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
{/if}

<!-- Mobile sidebar overlay -->
{#if mobileOpen}
  <div class="fixed inset-0 z-40 md:hidden">
    <button
      type="button"
      class="absolute inset-0 h-full w-full bg-stone-900/40"
      aria-label="Tutup menu navigasi"
      tabindex="-1"
      onclick={handleOverlayClick}
    ></button>
    <aside class="relative z-50 flex h-full w-72 max-w-[80vw] flex-col bg-white shadow-xl">
      <div class="flex h-14 items-center justify-between border-b border-stone-200/80 px-3">
        <span class="text-sm font-semibold tracking-tight text-stone-800">New Trello</span>
        <button
          type="button"
          onclick={handleOverlayClick}
          class="flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-600"
          aria-label="Tutup menu"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
            <path d="M5 5l10 10M15 5l-10 10" />
          </svg>
        </button>
      </div>
      <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-2.5 py-3">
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
