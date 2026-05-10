<script lang="ts">
  import type { Snippet } from 'svelte';
  import Sidebar from './Sidebar.svelte';
  import Topbar from './Topbar.svelte';
  import type { SessionUser, VisibleBoard, VisibleWorkspace } from '../../api/auth-api.js';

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
</script>

<div class="flex min-h-screen bg-slate-50 text-slate-900">
  <Sidebar
    {workspaces}
    {selectedWorkspaceId}
    {onSelectWorkspace}
    {boards}
    {activeBoardId}
    mobileOpen={mobileMenuOpen}
    onMobileClose={() => (mobileMenuOpen = false)}
  />
  <div class="flex min-h-screen flex-1 flex-col">
    <Topbar
      {user}
      {isMaster}
      title={pageTitle}
      commandContext={{ workspaceId: selectedWorkspaceId, boardId: activeBoardId }}
      onMenuToggle={() => (mobileMenuOpen = !mobileMenuOpen)}
    />
    <main class="flex-1 px-3 py-3 md:px-6 md:py-5">
      {#if children}{@render children()}{/if}
    </main>
  </div>
</div>
