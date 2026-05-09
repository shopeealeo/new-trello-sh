<script lang="ts">
  import CommandResultItem from './CommandResultItem.svelte';
  import type { CommandResultItem as ResultItem } from '$lib/api/command-api.js';

  interface Props {
    label: string;
    items: ResultItem[];
    selectedIndex: number;
    startIndex: number;
    onSelect: (item: ResultItem) => void;
  }
  let { label, items, selectedIndex, startIndex, onSelect }: Props = $props();
</script>

<div class="mt-2">
  <p class="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
    {label}
  </p>
  <ul class="flex flex-col">
    {#each items as item, i (item.id)}
      <CommandResultItem
        item={item}
        active={selectedIndex === startIndex + i}
        onSelect={() => onSelect(item)}
      />
    {/each}
  </ul>
</div>
