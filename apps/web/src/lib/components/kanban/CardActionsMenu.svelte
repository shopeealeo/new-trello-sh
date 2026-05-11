<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  interface ListOption {
    id: string;
    name: string;
  }

  interface BoardOption {
    id: string;
    name: string;
  }

  interface Props {
    onEdit: () => void;
    onArchive: () => void;
    onDelete: () => void;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
    canMove: boolean;
    /** List lain di board saat ini (exclude list kartu ini sendiri) */
    otherLists?: ListOption[];
    /** Board lain di workspace */
    otherBoards?: BoardOption[];
    onMoveToList?: (listId: string) => void;
    onMoveToBoard?: (boardId: string) => void;
  }

  let {
    onEdit,
    onArchive,
    onDelete,
    canUpdate,
    canArchive,
    canDelete,
    canMove,
    otherLists = [],
    otherBoards = [],
    onMoveToList,
    onMoveToBoard,
  }: Props = $props();

  let open = $state(false);
  let submenu = $state<'list' | 'board' | null>(null);
  let buttonRef = $state<HTMLButtonElement | null>(null);
  let menuRef = $state<HTMLDivElement | null>(null);

  function handleClickOutside(event: MouseEvent) {
    if (!open) return;
    const target = event.target as Node;
    if (buttonRef?.contains(target) || menuRef?.contains(target)) return;
    open = false;
    submenu = null;
  }

  onMount(() => document.addEventListener('mousedown', handleClickOutside));
  onDestroy(() => document.removeEventListener('mousedown', handleClickOutside));

  function close() {
    open = false;
    submenu = null;
  }

  const hasAnyItem = $derived(
    canUpdate || canArchive || canDelete ||
    (canMove && otherLists.length > 0) ||
    (canMove && otherBoards.length > 0),
  );
</script>

{#if hasAnyItem}
  <div class="relative inline-block shrink-0">
    <button
      bind:this={buttonRef}
      type="button"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label="Aksi kartu"
      onclick={(e) => { e.stopPropagation(); open = !open; submenu = null; }}
      class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-700 focus:opacity-100"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="currentColor">
        <circle cx="4" cy="10" r="1.5" />
        <circle cx="10" cy="10" r="1.5" />
        <circle cx="16" cy="10" r="1.5" />
      </svg>
    </button>

    {#if open}
      <div
        bind:this={menuRef}
        role="menu"
        tabindex="-1"
        class="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => { if (e.key === 'Escape') close(); }}
      >
        {#if submenu === null}
          <!-- Main menu -->
          {#if canUpdate}
            <button type="button" role="menuitem" onclick={() => { close(); onEdit(); }}
              class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M13.5 3.5l3 3L7 16H4v-3L13.5 3.5z" />
              </svg>
              Ubah kartu
            </button>
          {/if}

          {#if canMove && otherLists.length > 0}
            <button type="button" role="menuitem" onclick={() => (submenu = 'list')}
              class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
              <span class="flex items-center gap-2">
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 10h12M10 4l6 6-6 6" />
                </svg>
                Pindah ke Daftar
              </span>
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
                <path d="M8 5l5 5-5 5" />
              </svg>
            </button>
          {/if}

          {#if canMove && otherBoards.length > 0}
            <button type="button" role="menuitem" onclick={() => (submenu = 'board')}
              class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
              <span class="flex items-center gap-2">
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="4" width="7" height="12" rx="1.5" />
                  <rect x="11" y="4" width="7" height="12" rx="1.5" />
                </svg>
                Pindah ke Papan
              </span>
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
                <path d="M8 5l5 5-5 5" />
              </svg>
            </button>
          {/if}

          {#if canArchive || canDelete}
            <div class="my-1 border-t border-slate-100"></div>
          {/if}

          {#if canArchive}
            <button type="button" role="menuitem" onclick={() => { close(); onArchive(); }}
              class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h14M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6M8 6V4h4v2" />
              </svg>
              Arsipkan kartu
            </button>
          {/if}

          {#if canDelete}
            <button type="button" role="menuitem" onclick={() => { close(); onDelete(); }}
              class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">
              <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 6h14M8 6V4h4v2M5 6v10a1 1 0 001 1h8a1 1 0 001-1V6" />
              </svg>
              Hapus kartu
            </button>
          {/if}

        {:else if submenu === 'list'}
          <!-- Submenu: pindah ke daftar -->
          <button type="button" onclick={() => (submenu = null)}
            class="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-50">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
              <path d="M12 5l-5 5 5 5" />
            </svg>
            Kembali
          </button>
          <div class="mb-1 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pilih Daftar</div>
          <div class="max-h-48 overflow-y-auto">
            {#each otherLists as list (list.id)}
              <button type="button" role="menuitem"
                onclick={() => { close(); onMoveToList?.(list.id); }}
                class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 shrink-0 text-slate-300" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
                  <path d="M4 6h12M4 10h12M4 14h8" />
                </svg>
                <span class="truncate">{list.name}</span>
              </button>
            {/each}
          </div>

        {:else if submenu === 'board'}
          <!-- Submenu: pindah ke papan -->
          <button type="button" onclick={() => (submenu = null)}
            class="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-50">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
              <path d="M12 5l-5 5 5 5" />
            </svg>
            Kembali
          </button>
          <div class="mb-1 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pilih Papan</div>
          <div class="max-h-48 overflow-y-auto">
            {#each otherBoards as board (board.id)}
              <button type="button" role="menuitem"
                onclick={() => { close(); onMoveToBoard?.(board.id); }}
                class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5 shrink-0 text-slate-300" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
                  <rect x="2" y="4" width="7" height="12" rx="1.5" />
                  <rect x="11" y="4" width="7" height="12" rx="1.5" />
                </svg>
                <span class="truncate">{board.name}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
{/if}
