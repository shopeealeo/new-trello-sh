<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  interface MenuItem {
    id: string;
    label: string;
    onSelect: () => void;
    disabled?: boolean;
    danger?: boolean;
  }

  interface Props {
    items: MenuItem[];
    /** Label tombol untuk aksesibilitas. */
    ariaLabel?: string;
    /** Lebar menu. */
    width?: 'sm' | 'md';
  }

  let { items, ariaLabel = 'Menu aksi', width = 'sm' }: Props = $props();

  let open = $state(false);
  let buttonRef = $state<HTMLButtonElement | null>(null);
  let menuRef = $state<HTMLDivElement | null>(null);

  function handleClickOutside(event: MouseEvent) {
    if (!open) return;
    const target = event.target as Node;
    if (buttonRef?.contains(target) || menuRef?.contains(target)) return;
    open = false;
  }

  onMount(() => {
    document.addEventListener('mousedown', handleClickOutside);
  });
  onDestroy(() => {
    document.removeEventListener('mousedown', handleClickOutside);
  });

  const widthClass = $derived(width === 'md' ? 'w-56' : 'w-44');

  function runItem(item: MenuItem) {
    if (item.disabled) return;
    open = false;
    item.onSelect();
  }
</script>

<div class="relative inline-block">
  <button
    bind:this={buttonRef}
    type="button"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={ariaLabel}
    onclick={(e) => { e.stopPropagation(); open = !open; }}
    class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
  >
    <svg aria-hidden="true" viewBox="0 0 20 20" class="h-5 w-5" fill="currentColor">
      <circle cx="4" cy="10" r="1.5" />
      <circle cx="10" cy="10" r="1.5" />
      <circle cx="16" cy="10" r="1.5" />
    </svg>
  </button>
  {#if open}
    <div
      bind:this={menuRef}
      role="menu"
      class="absolute right-0 z-20 mt-1 {widthClass} overflow-hidden rounded-xl border border-stone-200 bg-white p-1 shadow-lg"
    >
      {#each items as item (item.id)}
        <button
          type="button"
          role="menuitem"
          disabled={item.disabled}
          onclick={(e) => { e.stopPropagation(); runItem(item); }}
          class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm {item.disabled
            ? 'cursor-not-allowed text-stone-300'
            : item.danger
              ? 'text-rose-700 hover:bg-rose-50'
              : 'text-stone-700 hover:bg-stone-50'}"
        >
          {item.label}
        </button>
      {/each}
    </div>
  {/if}
</div>
