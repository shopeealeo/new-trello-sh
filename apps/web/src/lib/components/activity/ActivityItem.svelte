<script lang="ts">
  import { goto } from '$app/navigation';
  import Badge from '../common/Badge.svelte';
  import ActivityIcon from './ActivityIcon.svelte';
  import { labelForCategory, labelForEntity } from '$lib/permissions/activity-labels.js';
  import { sanitizeDeepLink } from '$lib/utils/deep-link.js';
  import type { ActivityLogItem } from '$lib/api/activity-api.js';

  interface Props {
    item: ActivityLogItem;
  }
  let { item }: Props = $props();

  const href = $derived(sanitizeDeepLink(item.deep_link_uri));
  const hasLink = $derived(href !== null);

  function formatTime(ms: number): string {
    return new Date(ms).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function handleNavigate() {
    if (!href) return;
    await goto(href);
  }
</script>

<article class="flex items-start gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200 transition-shadow hover:ring-slate-300">
  <ActivityIcon category={item.category} />
  <div class="min-w-0 flex-1">
    <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <span class="font-medium text-slate-700">
        {item.actor.display_name ?? 'Pengguna'}
      </span>
      <span>•</span>
      <span>{formatTime(item.created_at)}</span>
      <Badge tone="neutral">{labelForCategory(item.category)}</Badge>
      <Badge tone="neutral">{labelForEntity(item.entity_type)}</Badge>
    </div>
    <p class="mt-1 break-words text-sm text-slate-800">
      {item.summary ?? 'Aktivitas tanpa ringkasan.'}
    </p>
    {#if hasLink}
      <button
        type="button"
        onclick={handleNavigate}
        class="mt-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50"
      >
        Buka tautan langsung
      </button>
    {/if}
  </div>
</article>
