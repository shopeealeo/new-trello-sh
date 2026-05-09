<script lang="ts">
  import WorkspaceSwitcher from './WorkspaceSwitcher.svelte';
  import BoardList from './BoardList.svelte';
  import type { VisibleBoard, VisibleWorkspace } from '../../api/auth-api.js';

  interface Props {
    workspaces: VisibleWorkspace[];
    selectedWorkspaceId: string | null;
    onSelectWorkspace: (workspaceId: string) => void;
    boards: VisibleBoard[];
    activeBoardId?: string | null;
  }
  let {
    workspaces,
    selectedWorkspaceId,
    onSelectWorkspace,
    boards,
    activeBoardId = null,
  }: Props = $props();
</script>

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
