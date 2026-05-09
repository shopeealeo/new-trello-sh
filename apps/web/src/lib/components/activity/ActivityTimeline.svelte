<script lang="ts">
  import { onMount } from 'svelte';
  import ActivityItem from './ActivityItem.svelte';
  import ActivityFilters from './ActivityFilters.svelte';
  import ActivityEmptyState from './ActivityEmptyState.svelte';
  import ActivitySkeleton from './ActivitySkeleton.svelte';
  import ErrorState from '../common/ErrorState.svelte';
  import Button from '../common/Button.svelte';
  import { activityStore, type ActivityStoreState } from '$lib/stores/activity-store.js';
  import type { ActivityFilters as Filters } from '$lib/api/activity-api.js';

  interface Props {
    scope:
      | { kind: 'workspace'; workspaceId: string }
      | { kind: 'board'; boardId: string }
      | { kind: 'card'; cardId: string };
    title?: string;
  }

  let { scope, title = 'Riwayat Aktivitas' }: Props = $props();

  let state = $state<ActivityStoreState>({
    scope: null,
    filters: {},
    items: [],
    loading: false,
    loadingMore: false,
    error: null,
    nextCursor: null,
  });

  let unsub: (() => void) | null = null;
  onMount(() => {
    unsub = activityStore.subscribe((v) => {
      state = v;
    });
    void loadInitial();
    return () => unsub?.();
  });

  $effect(() => {
    // saat scope berubah, reload.
    void loadInitial();
  });

  async function loadInitial() {
    if (scope.kind === 'workspace') {
      await activityStore.loadWorkspaceActivity(scope.workspaceId, {});
    } else if (scope.kind === 'board') {
      await activityStore.loadBoardActivity(scope.boardId, {});
    } else {
      await activityStore.loadCardActivity(scope.cardId, {});
    }
  }

  async function handleFilterChange(filters: Filters) {
    if (scope.kind === 'workspace') {
      await activityStore.loadWorkspaceActivity(scope.workspaceId, filters);
    } else if (scope.kind === 'board') {
      await activityStore.loadBoardActivity(scope.boardId, filters);
    } else {
      await activityStore.loadCardActivity(scope.cardId, filters);
    }
  }

  async function handleReset() {
    await handleFilterChange({});
  }

  async function handleLoadMore() {
    await activityStore.loadMore();
  }

  function groupByDay(items: typeof state.items): { label: string; items: typeof state.items }[] {
    if (items.length === 0) return [];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterday = today - 24 * 60 * 60 * 1000;
    const groups = new Map<string, typeof state.items>();
    for (const item of items) {
      const d = new Date(item.created_at);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      let label: string;
      if (start === today) label = 'Hari ini';
      else if (start === yesterday) label = 'Kemarin';
      else
        label = d.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(item);
    }
    return Array.from(groups.entries()).map(([label, items]) => ({
      label,
      items,
    }));
  }

  let grouped = $derived(groupByDay(state.items));
</script>

<section aria-label={title} class="flex flex-col gap-4">
  <header class="flex flex-wrap items-center justify-between gap-2">
    <div>
      <h3 class="text-base font-semibold text-slate-900">{title}</h3>
      <p class="text-sm text-slate-500">Daftar perubahan terbaru.</p>
    </div>
    <Button variant="ghost" size="sm" onclick={() => activityStore.refresh()}>
      Muat ulang
    </Button>
  </header>

  <ActivityFilters
    filters={state.filters}
    onChange={handleFilterChange}
    onReset={handleReset}
  />

  {#if state.loading && state.items.length === 0}
    <ActivitySkeleton />
  {:else if state.error}
    <ErrorState
      title="Gagal memuat riwayat aktivitas"
      message={state.error}
      onRetry={() => handleFilterChange(state.filters)}
    />
  {:else if state.items.length === 0}
    <ActivityEmptyState />
  {:else}
    <div class="flex flex-col gap-5">
      {#each grouped as group (group.label)}
        <div class="flex flex-col gap-2">
          <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {group.label}
          </p>
          <div class="flex flex-col gap-2">
            {#each group.items as item (item.id)}
              <ActivityItem {item} />
            {/each}
          </div>
        </div>
      {/each}
    </div>

    {#if state.nextCursor}
      <div class="flex justify-center pt-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={state.loadingMore}
          onclick={handleLoadMore}
        >
          {state.loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
        </Button>
      </div>
    {/if}
  {/if}
</section>
