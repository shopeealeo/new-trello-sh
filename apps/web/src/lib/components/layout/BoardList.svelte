<script lang="ts">
  import { goto } from '$app/navigation';
  import Badge from '../common/Badge.svelte';
  import { workspaceStrings } from '../../i18n/workspace.js';
  import type { VisibleBoard } from '../../api/auth-api.js';

  interface Props {
    boards: VisibleBoard[];
    workspaceId: string | null;
    activeBoardId?: string | null;
  }
  let { boards, workspaceId, activeBoardId = null }: Props = $props();

  async function handleOpen(board: VisibleBoard) {
    await goto(`/app/workspaces/${board.workspace_id}/boards/${board.id}`);
  }
</script>

<section aria-label={workspaceStrings.boardList.title} class="flex flex-col gap-2">
  <div class="flex items-center justify-between px-3">
    <p class="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
      {workspaceStrings.boardList.title}
    </p>
  </div>

  {#if !workspaceId}
    <p class="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
      {workspaceStrings.dashboard.pickWorkspace}
    </p>
  {:else if boards.length === 0}
    <p class="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
      {workspaceStrings.boardList.empty}
    </p>
  {:else}
    <ul class="flex flex-col gap-0.5">
      {#each boards as board (board.id)}
        <li>
          <button
            type="button"
            onclick={() => handleOpen(board)}
            aria-current={board.id === activeBoardId ? 'page' : undefined}
            class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors {board.id === activeBoardId ? 'bg-brand-50 text-brand-700 border-l-[3px] border-brand-500 pl-2.5' : 'text-stone-600 hover:bg-stone-100/60 hover:text-stone-800'}"
          >
            <span class="flex-1 truncate">{board.name}</span>
            {#if board.visibility === 'private'}
              <Badge tone="warning">{workspaceStrings.boardList.privateBadge}</Badge>
            {:else if board.visibility === 'assigned_only'}
              <Badge tone="neutral">{workspaceStrings.boardList.assignedBadge}</Badge>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>
