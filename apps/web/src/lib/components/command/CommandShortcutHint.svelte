<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';

  let label = $state('Ctrl+K');
  onMount(() => {
    if (browser && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)) {
      label = '⌘K';
    }
  });
</script>

<div class="flex items-center justify-between gap-2 border-t border-stone-100 px-3 py-2 text-[11px] text-stone-500">
  <div class="flex items-center gap-2">
    <span class="rounded bg-stone-100 px-1.5 py-0.5 font-mono">{label}</span>
    <span>Buka / tutup</span>
  </div>
  <div class="flex items-center gap-2">
    <span class="rounded bg-stone-100 px-1.5 py-0.5 font-mono">↑ ↓</span>
    <span>Navigasi</span>
    <span class="rounded bg-stone-100 px-1.5 py-0.5 font-mono">Enter</span>
    <span>Buka</span>
  </div>
</div>
