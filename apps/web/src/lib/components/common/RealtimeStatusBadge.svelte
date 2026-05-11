<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { realtimeConnectionStatusStore, realtimeStatusLabels } from '$lib/stores/realtime-store.js';
  import type { RealtimeConnectionStatus } from '@new-trello/shared';

  let status = $state<RealtimeConnectionStatus>('idle');
  let unsub: (() => void) | null = null;

  onMount(() => {
    unsub = realtimeConnectionStatusStore.subscribe((v) => {
      status = v;
    });
  });
  onDestroy(() => {
    unsub?.();
  });

  const dotClasses: Record<RealtimeConnectionStatus, string> = {
    idle: 'bg-stone-300',
    connecting: 'bg-amber-400 animate-pulse',
    connected: 'bg-emerald-500',
    reconnecting: 'bg-amber-400 animate-pulse',
    disconnected: 'bg-rose-500',
    error: 'bg-rose-600',
  };

  const textTone: Record<RealtimeConnectionStatus, string> = {
    idle: 'text-stone-500',
    connecting: 'text-amber-700',
    connected: 'text-emerald-700',
    reconnecting: 'text-amber-700',
    disconnected: 'text-rose-700',
    error: 'text-rose-700',
  };
</script>

<span
  class="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-stone-200 {textTone[status]}"
  role="status"
  aria-live="polite"
  title={realtimeStatusLabels[status]}
>
  <span class="inline-block h-2 w-2 rounded-full {dotClasses[status]}" aria-hidden="true"></span>
  <span>{realtimeStatusLabels[status]}</span>
</span>
