<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    label: string;
    forId?: string;
    required?: boolean;
    hint?: string;
    error?: string | null;
    children?: Snippet;
  }

  let { label, forId, required = false, hint, error, children }: Props = $props();
</script>

<div class="flex flex-col gap-1.5">
  <label for={forId} class="text-sm font-medium text-slate-800">
    {label}
    {#if required}
      <span class="text-rose-600" aria-hidden="true">*</span>
    {/if}
  </label>
  {#if children}{@render children()}{/if}
  {#if error}
    <p class="text-xs text-rose-600">{error}</p>
  {:else if hint}
    <p class="text-xs text-slate-500">{hint}</p>
  {/if}
</div>
