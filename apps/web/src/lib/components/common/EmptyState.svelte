<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    body?: string;
    children?: Snippet;
  }
  let { title, body, children }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
  <h3 class="text-base font-semibold text-slate-800">{title}</h3>
  {#if body}
    <p class="mt-2 max-w-md text-sm leading-relaxed text-slate-600">{body}</p>
  {/if}
  {#if children}
    <div class="mt-4">{@render children()}</div>
  {/if}
</div>
