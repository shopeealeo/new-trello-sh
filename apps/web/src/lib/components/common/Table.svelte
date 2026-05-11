<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    headers: string[];
    empty?: string;
    isEmpty?: boolean;
    children?: Snippet;
  }

  let {
    headers,
    empty = 'Belum ada data.',
    isEmpty = false,
    children,
  }: Props = $props();
</script>

<div class="overflow-hidden rounded-xl border border-stone-200 bg-white">
  <div class="hidden md:block">
    <table class="min-w-full divide-y divide-stone-100 text-sm">
      <thead class="bg-stone-50">
        <tr>
          {#each headers as h (h)}
            <th class="px-4 py-3 text-left font-semibold uppercase tracking-wide text-xs text-stone-500">
              {h}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody class="divide-y divide-stone-100">
        {#if isEmpty}
          <tr>
            <td colspan={headers.length} class="px-4 py-6 text-center text-sm text-stone-500">
              {empty}
            </td>
          </tr>
        {:else if children}
          {@render children()}
        {/if}
      </tbody>
    </table>
  </div>
  <div class="block md:hidden">
    {#if isEmpty}
      <p class="px-4 py-6 text-center text-sm text-stone-500">{empty}</p>
    {:else if children}
      <div class="divide-y divide-stone-100">{@render children()}</div>
    {/if}
  </div>
</div>
