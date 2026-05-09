<script lang="ts">
  import { goto } from '$app/navigation';
  import type { VisibleWorkspace } from '../../api/auth-api.js';
  import { workspaceStrings } from '../../i18n/workspace.js';

  interface Props {
    workspaces: VisibleWorkspace[];
    selectedWorkspaceId: string | null;
    onSelect: (workspaceId: string) => void;
  }
  let { workspaces, selectedWorkspaceId, onSelect }: Props = $props();

  function roleLabel(role: VisibleWorkspace['role']): string {
    return workspaceStrings.roleLabel[role];
  }

  async function handleClick(workspaceId: string) {
    onSelect(workspaceId);
    await goto(`/app/workspaces/${workspaceId}`);
  }
</script>

<nav aria-label={workspaceStrings.switcher.title} class="flex flex-col gap-1">
  <p class="px-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
    {workspaceStrings.switcher.title}
  </p>

  {#if workspaces.length === 0}
    <p class="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
      {workspaceStrings.switcher.empty}
    </p>
  {:else}
    <ul class="flex flex-col gap-0.5">
      {#each workspaces as ws (ws.id)}
        <li>
          <button
            type="button"
            onclick={() => handleClick(ws.id)}
            aria-current={ws.id === selectedWorkspaceId ? 'page' : undefined}
            class="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors {ws.id === selectedWorkspaceId ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-100' : 'text-slate-700 hover:bg-slate-100'}"
          >
            <span class="flex-1 truncate font-medium">{ws.name}</span>
            <span class="text-[11px] text-slate-500">{roleLabel(ws.role)}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</nav>
