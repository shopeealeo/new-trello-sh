<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { toastStore, type ToastItem } from '$lib/stores/toast-store.js';

  let toasts = $state<ToastItem[]>([]);
  let unsub: (() => void) | undefined;

  onMount(() => {
    unsub = toastStore.subscribe((items) => {
      toasts = items;
    });
  });
  onDestroy(() => unsub?.());

  const toneClasses: Record<string, string> = {
    success: 'bg-emerald-50 text-emerald-900 ring-emerald-200',
    error: 'bg-rose-50 text-rose-900 ring-rose-200',
    info: 'bg-stone-50 text-stone-900 ring-stone-200',
    warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  };
</script>

<div
  class="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6"
  aria-live="polite"
  aria-atomic="true"
>
  {#each toasts as toast (toast.id)}
    <div
      role="status"
      class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-soft ring-1 ring-inset {toneClasses[toast.tone]}"
    >
      <span class="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        class="-mr-1 rounded p-1 text-stone-500 hover:bg-white/50"
        aria-label="Tutup notifikasi"
        onclick={() => toastStore.dismiss(toast.id)}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
          <path d="M5 5l10 10M15 5l-10 10" />
        </svg>
      </button>
    </div>
  {/each}
</div>
