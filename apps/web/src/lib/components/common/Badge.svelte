<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    tone?: 'neutral' | 'brand' | 'success' | 'warning' | 'danger';
    children?: Snippet;
  }
  let { tone = 'neutral', children }: Props = $props();

  const toneClasses: Record<NonNullable<Props['tone']>, string> = {
    neutral: 'bg-stone-100 text-stone-700 ring-stone-200',
    brand: 'bg-brand-50 text-brand-700 ring-brand-100',
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    warning: 'bg-amber-50 text-amber-700 ring-amber-100',
    danger: 'bg-rose-50 text-rose-700 ring-rose-100',
  };
</script>

<span
  class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset {toneClasses[tone]}"
>
  {#if children}{@render children()}{/if}
</span>
