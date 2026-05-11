<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { portal } from '$lib/utils/portal.js';

  interface Props {
    onEdit: () => void;
    onArchive: () => void;
    onDelete: () => void;
    onOpenMove: () => void;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
    canMove: boolean;
    hasOtherLists: boolean;
    hasOtherBoards: boolean;
  }

  let {
    onEdit,
    onArchive,
    onDelete,
    onOpenMove,
    canUpdate,
    canArchive,
    canDelete,
    canMove,
    hasOtherLists,
    hasOtherBoards,
  }: Props = $props();

  let open = $state(false);
  let buttonRef = $state<HTMLButtonElement | null>(null);
  let menuStyle = $state('');

  function computeMenuPosition() {
    if (!buttonRef) return;
    const rect = buttonRef.getBoundingClientRect();
    const menuW = 200;
    const spaceRight = window.innerWidth - rect.right;
    const left = spaceRight >= menuW + 8
      ? rect.right + 4
      : rect.left - menuW - 4;
    const top = Math.min(rect.top, window.innerHeight - 320);
    menuStyle = `position:fixed;top:${top}px;left:${left}px;width:${menuW}px;z-index:9999;`;
  }

  function handleClickOutside(event: MouseEvent) {
    if (!open) return;
    const target = event.target as Node;
    if (buttonRef?.contains(target)) return;
    // Check if click is inside portal menu
    const menu = document.getElementById('card-action-menu-portal');
    if (menu?.contains(target)) return;
    open = false;
  }

  onMount(() => document.addEventListener('mousedown', handleClickOutside));
  onDestroy(() => document.removeEventListener('mousedown', handleClickOutside));

  function toggleOpen(e: MouseEvent) {
    e.stopPropagation();
    if (!open) computeMenuPosition();
    open = !open;
  }

  function runAction(fn: () => void) {
    open = false;
    fn();
  }

  const canMoveCard = $derived(canMove && (hasOtherLists || hasOtherBoards));
  const hasAnyItem = $derived(canUpdate || canMoveCard || canArchive || canDelete);
</script>

{#if hasAnyItem}
  <!-- Tombol ✏️ — absolute di pojok kanan atas kartu, muncul saat hover -->
  <button
    bind:this={buttonRef}
    type="button"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label="Aksi kartu"
    onclick={toggleOpen}
    class="absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-md bg-white/80 text-stone-500 opacity-0 shadow-sm ring-1 ring-black/10 backdrop-blur-sm transition-opacity group-hover:opacity-100 hover:bg-white hover:text-stone-800 focus:opacity-100"
  >
    <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
      <path d="M13.5 3.5l3 3L7 16H4v-3L13.5 3.5z" />
    </svg>
  </button>

  {#if open}
    <!-- Portal menu — rendered at body level, posisi dihitung dari bounding rect -->
    <div
      use:portal
      id="card-action-menu-portal"
      role="menu"
      tabindex="-1"
      style={menuStyle}
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => { if (e.key === 'Escape') { open = false; } }}
      class="overflow-hidden rounded-xl border border-stone-200 bg-white p-1 shadow-xl"
    >
      {#if canUpdate}
        <button type="button" role="menuitem"
          onclick={() => runAction(onEdit)}
          class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-50">
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-stone-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M13.5 3.5l3 3L7 16H4v-3L13.5 3.5z" />
          </svg>
          Ubah kartu
        </button>
      {/if}

      {#if canMoveCard}
        <button type="button" role="menuitem"
          onclick={() => runAction(onOpenMove)}
          class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-50">
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-stone-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 10h12M10 4l6 6-6 6" />
          </svg>
          Pindah kartu
        </button>
      {/if}

      {#if (canUpdate || canMoveCard) && (canArchive || canDelete)}
        <div class="my-1 border-t border-stone-100"></div>
      {/if}

      {#if canArchive}
        <button type="button" role="menuitem"
          onclick={() => runAction(onArchive)}
          class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-stone-700 hover:bg-stone-50">
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-stone-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h14M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6M8 6V4h4v2" />
          </svg>
          Arsipkan
        </button>
      {/if}

      {#if canDelete}
        <button type="button" role="menuitem"
          onclick={() => runAction(onDelete)}
          class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">
          <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h14M8 6V4h4v2M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6" />
          </svg>
          Hapus
        </button>
      {/if}
    </div>
  {/if}
{/if}
