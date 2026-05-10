<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { browser } from '$app/environment';
  import UserMenu from './UserMenu.svelte';
  import Badge from '../common/Badge.svelte';
  import { commandStore } from '$lib/stores/command-store.js';
  import type { SessionUser } from '../../api/auth-api.js';

  interface Props {
    user: SessionUser;
    isMaster: boolean;
    title?: string;
    commandContext?: { workspaceId: string | null; boardId: string | null };
    onMenuToggle?: () => void;
    sidebarCollapsed?: boolean;
    onExpandSidebar?: () => void;
  }
  let {
    user,
    isMaster,
    title,
    commandContext = { workspaceId: null, boardId: null },
    onMenuToggle,
    sidebarCollapsed = false,
    onExpandSidebar,
  }: Props = $props();

  let shortcutLabel = $state('Ctrl+K');

  onMount(() => {
    if (browser && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)) {
      shortcutLabel = '⌘K';
    }
  });
  onDestroy(() => {});

  function openCommandCenter() {
    commandStore.open(commandContext);
  }
</script>

<header class="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-slate-200/80 bg-white/95 px-3 backdrop-blur md:px-4">
  <div class="flex items-center gap-2">
    <!-- Mobile hamburger -->
    <button
      type="button"
      onclick={onMenuToggle}
      class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 md:hidden"
      aria-label="Buka menu navigasi"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4.5 w-4.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
        <path d="M3 5h14M3 10h14M3 15h14" />
      </svg>
    </button>
    <!-- Desktop: show sidebar expand button when collapsed -->
    {#if sidebarCollapsed}
      <button
        type="button"
        onclick={onExpandSidebar}
        class="hidden h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 md:inline-flex"
        aria-label="Tampilkan panel navigasi"
        title="Tampilkan panel navigasi"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 4l6 6-6 6" />
        </svg>
      </button>
    {/if}
    {#if title}
      <h1 class="truncate text-sm font-medium text-slate-800">{title}</h1>
    {:else}
      <span class="text-sm text-slate-500">Dasbor</span>
    {/if}
    {#if isMaster}
      <Badge tone="brand">Akun Master</Badge>
    {/if}
  </div>
  <div class="flex items-center gap-1.5">
    <button
      type="button"
      onclick={openCommandCenter}
      class="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-50 md:inline-flex"
      aria-label="Buka Pusat Perintah"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="9" cy="9" r="6" />
        <path d="M17 17l-3.5-3.5" />
      </svg>
      <span class="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-400">
        {shortcutLabel}
      </span>
    </button>
    <button
      type="button"
      onclick={openCommandCenter}
      class="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 md:hidden"
      aria-label="Buka Pusat Perintah"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="9" cy="9" r="6" />
        <path d="M17 17l-3.5-3.5" />
      </svg>
    </button>
    <UserMenu {user} {isMaster} />
  </div>
</header>
