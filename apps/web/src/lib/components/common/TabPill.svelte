<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    active?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    onclick?: (event: MouseEvent) => void;
    children?: Snippet;
  }

  let { active = false, disabled = false, ariaLabel, onclick, children }: Props = $props();
</script>

<button
  type="button"
  {disabled}
  aria-label={ariaLabel}
  aria-pressed={active}
  onclick={onclick}
  class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 {active
    ? 'bg-brand-50 text-brand-700'
    : 'text-stone-600 hover:bg-stone-100/60 hover:text-stone-800'}"
>
  {#if children}{@render children()}{/if}
</button>
