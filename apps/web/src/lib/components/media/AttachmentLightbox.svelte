<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { formatBytes } from '$lib/utils/format-bytes.js';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    open: boolean;
    attachment: AttachmentItem | null;
    onClose: () => void;
    onSetAsCover?: (attachment: AttachmentItem) => void;
  }
  let { open, attachment, onClose, onSetAsCover }: Props = $props();

  let zoom = $state(1);
  const MIN_ZOOM = 0.5;
  const MAX_ZOOM = 3;
  const ZOOM_STEP = 0.25;

  function zoomIn() {
    zoom = Math.min(MAX_ZOOM, zoom + ZOOM_STEP);
  }
  function zoomOut() {
    zoom = Math.max(MIN_ZOOM, zoom - ZOOM_STEP);
  }
  function resetZoom() {
    zoom = 1;
  }

  function handleKey(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomIn();
    } else if (event.key === '-') {
      event.preventDefault();
      zoomOut();
    } else if (event.key === '0') {
      event.preventDefault();
      resetZoom();
    }
  }

  $effect(() => {
    if (open) zoom = 1;
  });

  onMount(() => {
    document.addEventListener('keydown', handleKey);
  });
  onDestroy(() => {
    document.removeEventListener('keydown', handleKey);
  });

  const isImage = $derived(attachment?.mime_type?.startsWith('image/') ?? false);
  const displayUrl = $derived(attachment?.preview_url ?? attachment?.canonical_url ?? '');
</script>

{#if open && attachment}
  <div class="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 backdrop-blur-sm">
    <!-- Toolbar -->
    <header class="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-900/70 px-4 py-2 text-white">
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium">{attachment.filename}</p>
        <p class="text-xs text-slate-400">{formatBytes(attachment.size_bytes)}</p>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        {#if isImage}
          <button
            type="button"
            onclick={zoomOut}
            disabled={zoom <= MIN_ZOOM}
            class="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-40"
            aria-label="Perkecil"
            title="Perkecil (-)"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="9" cy="9" r="6" />
              <path d="M6 9h6M17 17l-3.5-3.5" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            onclick={resetZoom}
            class="flex h-8 items-center rounded-md px-2 text-xs hover:bg-white/10"
            aria-label="Reset zoom"
            title="Reset zoom (0)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onclick={zoomIn}
            disabled={zoom >= MAX_ZOOM}
            class="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-40"
            aria-label="Perbesar"
            title="Perbesar (+)"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="9" cy="9" r="6" />
              <path d="M6 9h6M9 6v6M17 17l-3.5-3.5" stroke-linecap="round" />
            </svg>
          </button>
          <div class="mx-1 h-5 w-px bg-white/20"></div>
        {/if}
        {#if onSetAsCover && isImage}
          <button
            type="button"
            onclick={() => attachment && onSetAsCover(attachment)}
            class="flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium hover:bg-white/10"
            aria-label="Jadikan cover kartu"
            title="Jadikan cover kartu"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="14" height="12" rx="2" />
              <path d="M3 12l3-3 4 4 3-3 4 4" />
            </svg>
            Jadikan cover
          </button>
        {/if}
        <a
          href={displayUrl}
          target="_blank"
          rel="noopener"
          class="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10"
          aria-label="Buka di tab baru"
          title="Buka di tab baru"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 4h4v4M16 4l-7 7M8 6H5v9h9v-3" />
          </svg>
        </a>
        <button
          type="button"
          onclick={onClose}
          class="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10"
          aria-label="Tutup pratinjau"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
            <path d="M5 5l10 10M15 5l-10 10" />
          </svg>
        </button>
      </div>
    </header>

    <!-- Scroll container for image (tall/panjang bisa di-scroll) -->
    <div class="relative flex-1 overflow-auto">
      <button
        type="button"
        class="absolute inset-0 h-full w-full cursor-default bg-transparent"
        aria-label="Tutup pratinjau"
        tabindex="-1"
        onclick={onClose}
      ></button>
      <div class="relative z-10 flex min-h-full items-start justify-center p-4">
        {#if isImage}
          <div
            role="presentation"
            onclick={(e) => e.stopPropagation()}
          >
            <img
              src={displayUrl}
              alt={attachment.filename}
              class="max-w-none select-none origin-top transition-transform"
              style="transform: scale({zoom}); transform-origin: top center;"
              draggable="false"
            />
          </div>
        {:else}
          <div class="rounded-lg bg-white p-6 text-center text-slate-700 shadow-xl">
            <p class="mb-2 text-sm">Pratinjau tidak tersedia untuk tipe berkas ini.</p>
            <a href={displayUrl} target="_blank" rel="noopener" class="text-sm font-medium text-brand-600 hover:underline">
              Buka berkas di tab baru
            </a>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}
