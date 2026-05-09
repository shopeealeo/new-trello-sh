<script lang="ts">
  import type { CommandResultItem as ResultItem } from '$lib/api/command-api.js';

  interface Props {
    item: ResultItem;
    active: boolean;
    onSelect: () => void;
  }
  let { item, active, onSelect }: Props = $props();
</script>

<li>
  <button
    type="button"
    onclick={onSelect}
    aria-current={active ? 'true' : undefined}
    class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors {active ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-slate-50'}"
  >
    <span
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-semibold uppercase text-slate-500"
      aria-hidden="true"
    >
      {item.icon.slice(0, 2)}
    </span>
    <span class="min-w-0 flex-1">
      <p class="truncate text-sm font-medium">{item.title}</p>
      {#if item.subtitle}
        <p class="truncate text-xs text-slate-500">{item.subtitle}</p>
      {/if}
    </span>
    {#if item.type === 'action'}
      <span class="text-[10px] uppercase tracking-wider text-slate-400">Aksi</span>
    {/if}
  </button>
</li>
