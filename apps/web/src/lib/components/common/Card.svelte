<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    extraClass?: string;
    children?: Snippet;
  }
  let { extraClass = '', children }: Props = $props();
</script>

<section
  class="rounded-xl border border-slate-200 bg-white p-5 shadow-soft {extraClass}"
>
  {#if children}{@render children()}{/if}
</section>
