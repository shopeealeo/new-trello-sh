<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import type { Snippet } from 'svelte';
  import Sidebar from './Sidebar.svelte';
  import Topbar from './Topbar.svelte';
  import type { SessionUser, VisibleBoard, VisibleWorkspace } from '../../api/auth-api.js';

  const SIDEBAR_COLLAPSED_KEY = 'nt:sidebar-collapsed';

  interface Props {
    user: SessionUser;
    isMaster: boolean;
    workspaces: VisibleWorkspace[];
    selectedWorkspaceId: string | null;
    onSelectWorkspace: (workspaceId: string) => void;
    boards: VisibleBoard[];
    activeBoardId?: string | null;
    pageTitle?: string;
    children?: Snippet;
  }
  let {
    user,
    isMaster,
    workspaces,
    selectedWorkspaceId,
    onSelectWorkspace,
    boards,
    activeBoardId = null,
    pageTitle,
    children,
  }: Props = $props();

  let mobileMenuOpen = $state(false);
  let sidebarCollapsed = $state(false);

  onMount(() => {
    if (browser) {
      sidebarCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    }
  });

  function toggleSidebarCollapse() {
    sidebarCollapsed = !sidebarCollapsed;
    if (browser) {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? '1' : '0');
    }
  }
</script>

<div class="flex min-h-screen bg-stone-50 text-stone-800">
  <Sidebar
    {workspaces}
    {selectedWorkspaceId}
    {onSelectWorkspace}
    {boards}
    {activeBoardId}
    mobileOpen={mobileMenuOpen}
    onMobileClose={() => (mobileMenuOpen = false)}
    collapsed={sidebarCollapsed}
    onToggleCollapse={toggleSidebarCollapse}
  />
  <div class="flex min-h-screen flex-1 flex-col">
    <Topbar
      {user}
      {isMaster}
      title={pageTitle}
      commandContext={{ workspaceId: selectedWorkspaceId, boardId: activeBoardId }}
      onMenuToggle={() => (mobileMenuOpen = !mobileMenuOpen)}
      sidebarCollapsed={sidebarCollapsed}
      onExpandSidebar={() => toggleSidebarCollapse()}
    />
    <main class="flex-1 overflow-x-hidden px-3 py-2 md:px-4 md:py-3">
      {#if children}{@render children()}{/if}
    </main>
  </div>
</div>
