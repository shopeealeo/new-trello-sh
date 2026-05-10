<script lang="ts">
  import CardActionsMenu from './CardActionsMenu.svelte';
  import { getLabelStyle } from '$lib/constants/label-colors.js';
  import { resolveThumbUrl } from '$lib/utils/attachment-url.js';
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

  // Priority accent di outer card — left border warna + optional dot.
  // Prinsip Trello: priority ditampilkan jelas tapi tidak norak.
  const PRIORITY_ACCENT: Record<CardPriority, { border: string; dot: string; label: string }> = {
    low: { border: 'border-l-slate-300', dot: 'bg-slate-400', label: 'text-slate-500' },
    normal: { border: 'border-l-blue-400', dot: 'bg-blue-500', label: 'text-blue-700' },
    high: { border: 'border-l-amber-400', dot: 'bg-amber-500', label: 'text-amber-700' },
    urgent: { border: 'border-l-rose-500', dot: 'bg-rose-600', label: 'text-rose-700' },
  };

  function formatDue(due: number): string {
    return new Date(due).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
    });
  }

  const priorityAccent = $derived(card.priority ? PRIORITY_ACCENT[card.priority] : null);
  const hasLabels = $derived((card.labels?.length ?? 0) > 0);
  const hasCover = $derived(!!card.cover);
  const attachmentCount = $derived(card.attachment_count ?? 0);
  const commentCount = $derived(card.comment_count ?? 0);
</script>

<div
  class="group flex flex-col overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-black/[0.06] transition-all hover:ring-brand-300 hover:shadow-md cursor-pointer {priorityAccent ? `border-l-[3px] ${priorityAccent.border}` : ''}"
  onclick={onOpenDetail}
  onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(); } }}
  role="button"
  tabindex="0"
  aria-label="Buka detail kartu: {card.title}"
>
  <!-- Cover image at top — Trello-style: width fit, height natural up to max-h-48.
       Image portrait ekstrem akan ter-crop (object-cover), landscape/square tampil penuh. -->
  {#if hasCover && card.cover}
    <img
      src={resolveThumbUrl(card.cover)}
      alt=""
      class="block w-full max-h-48 object-cover"
      loading="lazy"
    />
  {/if}

  <div class="flex flex-col gap-1.5 px-3 py-2">
    <!-- Label color bars (Trello-style compact) -->
    {#if hasLabels}
      <div class="flex flex-wrap gap-1">
        {#each card.labels ?? [] as label (label.id)}
          <span
            class="h-2 w-10 rounded-full"
            style="background-color: {getLabelStyle(label.color).backgroundColor};"
            title={label.name}
            aria-label={label.name}
          ></span>
        {/each}
      </div>
    {/if}

    <!-- Title + actions menu -->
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

    <!-- Metadata row: priority + mini icons + due date -->
    {#if card.priority || card.description || card.due_at || attachmentCount > 0 || commentCount > 0}
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {#if card.priority && priorityAccent}
          <span class="inline-flex items-center gap-1 {priorityAccent.label}">
            <span class="h-1.5 w-1.5 rounded-full {priorityAccent.dot}"></span>
            <span class="font-medium">{PRIORITY_LABELS[card.priority]}</span>
          </span>
        {/if}
        {#if card.description}
          <span class="inline-flex items-center text-slate-400" title="Memiliki deskripsi" aria-label="Memiliki deskripsi">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
              <path d="M4 6h12M4 10h12M4 14h8" />
            </svg>
          </span>
        {/if}
        {#if attachmentCount > 0}
          <span class="inline-flex items-center gap-0.5 text-slate-500" title="{attachmentCount} lampiran" aria-label="{attachmentCount} lampiran">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 6l-6 6a2.5 2.5 0 103.5 3.5L17 9a4 4 0 10-5.5-5.5L5 10" />
            </svg>
            <span class="text-[11px] tabular-nums">{attachmentCount}</span>
          </span>
        {/if}
        {#if commentCount > 0}
          <span class="inline-flex items-center gap-0.5 text-slate-500" title="{commentCount} komentar" aria-label="{commentCount} komentar">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3.5 w-3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 5a2 2 0 012-2h8a2 2 0 012 2v6a2 2 0 01-2 2h-3l-4 3v-3H6a2 2 0 01-2-2V5z" />
            </svg>
            <span class="text-[11px] tabular-nums">{commentCount}</span>
          </span>
        {/if}
        {#if card.due_at}
          <span class="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">
            <svg aria-hidden="true" viewBox="0 0 20 20" class="h-3 w-3" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
              <rect x="3" y="4" width="14" height="13" rx="2" />
              <path d="M7 3v4M13 3v4M3 9h14" />
            </svg>
            {formatDue(card.due_at)}
          </span>
        {/if}
      </div>
    {/if}
  </div>
</div>
