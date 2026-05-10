<script lang="ts">
  import { getLabelStyle } from '$lib/constants/label-colors.js';

  interface Props {
    name: string;
    color: string;
    compact?: boolean;
  }
  let { name, color, compact = false }: Props = $props();

  const style = $derived(getLabelStyle(color));
</script>

{#if compact}
  <span
    class="inline-block h-2 w-8 rounded-full"
    style="background-color: {style.backgroundColor};"
    title={name}
    aria-label={name}
  ></span>
{:else}
  <span
    class="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium"
    style="background-color: {style.backgroundColor}; color: {style.color};"
  >
    {name}
  </span>
{/if}
