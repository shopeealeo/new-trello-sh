<script lang="ts">
  import Badge from '../common/Badge.svelte';
  import CardActionsMenu from './CardActionsMenu.svelte';
  import type { CardPriority, KanbanCardRow } from '$lib/api/board-api.js';

  interface Props {
    card: KanbanCardRow;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
    onOpenDetail: () => void;
    onEdit: () => void;
    onArchive: () => void;
    onDelete: () => void;
  }

  let {
    card,
    canUpdate,
    canArchive,
    canDelete,
    onOpenDetail,
    onEdit,
    onArchive,
    onDelete,
  }: Props = $props();

  const PRIORITY_LABELS: Record<CardPriority, string> = {
    low: 'Rendah',
    normal: 'Normal',
    high: 'Tinggi',
    urgent: 'Mendesak',
  };
  const PRIORITY_TONE: Record<
    CardPriority,
    'neutral' | 'brand' | 'warning' | 'danger' | 'success'
  > = {
    low: 'neutral',
    normal: 'brand',
    high: 'warning',
    urgent: 'danger',
  };

  function formatDue(due: number): string {
    return new Date(due).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
    });
  }
</script>

<div
  class="group flex flex-col gap-2 rounded-lg bg-white px-3 py-2.5 shadow-sm ring-1 ring-black/[0.06] transition-all hover:ring-brand-300 hover:shadow-md cursor-pointer"
  onclick={onOpenDetail}
  onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(); } }}
  role="button"
  tabindex="0"
  aria-label="Buka detail kartu: {card.title}"
>
  <div class="flex items-start justify-between gap-2">
    <div class="min-w-0 flex-1 text-left">
      <h4 class="break-words text-sm font-medium text-slate-900">{card.title}</h4>
    </div>
    <CardActionsMenu
      onEdit={onEdit}
      onArchive={onArchive}
      onDelete={onDelete}
      canUpdate={canUpdate}
      canArchive={canArchive}
      canDelete={canDelete}
    />
  </div>

  <div class="flex flex-wrap items-center gap-1.5 text-xs">
    {#if card.priority}
      <Badge tone={PRIORITY_TONE[card.priority]}>
        {PRIORITY_LABELS[card.priority]}
      </Badge>
    {/if}
    {#if card.description}
      <span class="inline-flex items-center gap-1 text-slate-500" title="Memiliki deskripsi">
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <path d="M4 6h12M4 10h12M4 14h8" />
        </svg>
        Deskripsi
      </span>
    {/if}
    {#if card.due_at}
      <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
        <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <rect x="3" y="4" width="14" height="13" rx="2" />
          <path d="M7 3v4M13 3v4M3 9h14" />
        </svg>
        {formatDue(card.due_at)}
      </span>
    {/if}
  </div>
</div>
