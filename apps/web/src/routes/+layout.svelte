<script lang="ts">
  import type { Snippet } from 'svelte';
  import '../app.css';

  interface Props {
    children?: Snippet;
  }
  let { children }: Props = $props();
</script>

<svelte:head>
  <title>New Trello</title>
</svelte:head>

{#if children}
  {@render children()}
{/if}
