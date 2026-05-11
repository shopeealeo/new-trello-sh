<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import type { Snippet } from 'svelte';
  import { portal } from '$lib/utils/portal.js';

  interface Props {
    open: boolean;
    title: string;
    description?: string;
    onClose: () => void;
    size?: 'sm' | 'md' | 'lg';
    children?: Snippet;
    footer?: Snippet;
  }

  let {
    open,
    title,
    description,
    onClose,
    size = 'md',
    children,
    footer,
  }: Props = $props();

  const sizeClasses: Record<NonNullable<Props['size']>, string> = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
  };

  function handleKey(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }

  onMount(() => {
    document.addEventListener('keydown', handleKey);
  });
  onDestroy(() => {
    document.removeEventListener('keydown', handleKey);
  });
</script>

{#if open}
  <!-- Backdrop — teleport ke body agar fixed positioning relatif ke viewport -->
  <div use:portal class="fixed inset-0 z-50 bg-stone-900/40" aria-hidden="true" onclick={onClose}></div>

  <!-- Modal card — teleport ke body -->
  <div
    use:portal
    role="dialog"
    aria-modal="true"
    aria-label={title}
    class="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] -transtone-x-1/2 -transtone-y-1/2 {sizeClasses[size]} flex max-h-[calc(100vh-2rem)] flex-col rounded-2xl bg-white shadow-xl ring-1 ring-stone-200 sm:w-full"
  >
    <header class="flex shrink-0 items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
      <div>
        <h2 class="text-base font-semibold text-stone-900">{title}</h2>
        {#if description}
          <p class="mt-1 text-sm text-stone-500">{description}</p>
        {/if}
      </div>
      <button
        type="button"
        onclick={onClose}
        class="-mr-2 rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
        aria-label="Tutup"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
          <path d="M5 5l10 10M15 5l-10 10" />
        </svg>
      </button>
    </header>
    <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {#if children}{@render children()}{/if}
    </div>
    {#if footer}
      <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-stone-100 px-5 py-3">
        {@render footer()}
      </footer>
    {/if}
  </div>
{/if}
