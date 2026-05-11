<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { browser } from '$app/environment';
  import CommandSearchInput from './CommandSearchInput.svelte';
  import CommandResultGroup from './CommandResultGroup.svelte';
  import CommandEmptyState from './CommandEmptyState.svelte';
  import CommandShortcutHint from './CommandShortcutHint.svelte';
  import { commandStore, type CommandStoreState } from '$lib/stores/command-store.js';
  import { sanitizeDeepLink } from '$lib/utils/deep-link.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import type { CommandResultItem } from '$lib/api/command-api.js';

  let state = $state<CommandStoreState>({
    isOpen: false,
    query: '',
    groups: [],
    loading: false,
    error: null,
    selectedIndex: 0,
    context: { workspaceId: null, boardId: null },
    flatItems: [],
  });
  let unsub: (() => void) | null = null;

  onMount(() => {
    unsub = commandStore.subscribe((v) => {
      state = v;
    });
    if (browser) {
      document.addEventListener('keydown', handleGlobalKey);
    }
  });

  onDestroy(() => {
    unsub?.();
    if (browser) {
      document.removeEventListener('keydown', handleGlobalKey);
    }
  });

  function handleGlobalKey(event: KeyboardEvent) {
    const isToggle =
      (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    if (isToggle) {
      event.preventDefault();
      commandStore.toggle();
      return;
    }
    if (!state.isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      commandStore.close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      commandStore.moveSelection(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      commandStore.moveSelection(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const current = commandStore.selectCurrent();
      if (current) void handleSelect(current);
    }
  }

  async function handleSelect(item: CommandResultItem) {
    const href = sanitizeDeepLink(item.deep_link_uri);
    if (!href) {
      toastStore.error('Anda tidak memiliki akses ke item ini.');
      return;
    }
    commandStore.close();
    await goto(href);
  }

  function handleQuery(value: string) {
    commandStore.setQuery(value);
  }

  let flatIndex = 0;

  function groupsWithOffsets(groups: CommandStoreState['groups']) {
    const out: { label: string; items: CommandResultItem[]; startIndex: number }[] = [];
    let offset = 0;
    for (const g of groups) {
      out.push({ label: g.label, items: g.items, startIndex: offset });
      offset += g.items.length;
    }
    return out;
  }
</script>

{#if state.isOpen}
  <div
    class="fixed inset-0 z-50 flex items-start justify-center bg-stone-900/40 pt-20"
    role="dialog"
    aria-modal="true"
    aria-label="Pusat Perintah"
  >
    <button
      type="button"
      class="absolute inset-0 h-full w-full cursor-default"
      aria-label="Tutup Pusat Perintah"
      tabindex="-1"
      onclick={() => commandStore.close()}
    ></button>
    <div class="relative z-10 w-full max-w-xl rounded-2xl bg-white shadow-xl ring-1 ring-stone-200">
      <CommandSearchInput
        value={state.query}
        loading={state.loading}
        onInput={handleQuery}
        onClose={() => commandStore.close()}
      />
      <div class="max-h-[60vh] overflow-y-auto px-2 pb-2">
        {#if state.error}
          <p role="alert" class="m-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
            {state.error}
          </p>
        {:else if state.groups.length === 0 && !state.loading}
          <CommandEmptyState />
        {:else}
          {#each groupsWithOffsets(state.groups) as group (group.label)}
            <CommandResultGroup
              label={group.label}
              items={group.items}
              selectedIndex={state.selectedIndex}
              startIndex={group.startIndex}
              onSelect={handleSelect}
            />
          {/each}
        {/if}
      </div>
      <CommandShortcutHint />
    </div>
  </div>
{/if}
