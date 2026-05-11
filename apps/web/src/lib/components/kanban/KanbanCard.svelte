<script lang="ts">
  import CardActionsMenu from './CardActionsMenu.svelte';
  import MoveCardModal from './MoveCardModal.svelte';
  import ImagePreviewLightbox from '$lib/components/media/ImagePreviewLightbox.svelte';
  import { getLabelStyle } from '$lib/constants/label-colors.js';
  import { resolveThumbUrl, resolveFullUrl } from '$lib/utils/attachment-url.js';
  import type { CardPriority, KanbanCardRow } from '$lib/api/board-api.js';

  interface ListOption { id: string; name: string; }
  interface BoardOption { id: string; name: string; }

  interface Props {
    card: KanbanCardRow;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
    canMove: boolean;
    otherLists?: ListOption[];
    otherBoards?: BoardOption[];
    currentBoardId?: string;
    currentBoardName?: string;
    currentListName?: string;
    currentPosition?: number;
    currentListCardCount?: number;
    onOpenDetail: () => void;
    onEdit: () => void;
    onArchive: () => void;
    onDelete: () => void;
    onMoveToList?: (listId: string, position: number) => void;
    onMoveToBoard?: (boardId: string, listId: string, position: number) => void;
  }

  let {
    card,
    canUpdate,
    canArchive,
    canDelete,
    canMove,
    otherLists = [],
    otherBoards = [],
    currentBoardId = '',
    currentBoardName = '',
    currentListName = '',
    currentPosition = 1,
    currentListCardCount = 1,
    onOpenDetail,
    onEdit,
    onArchive,
    onDelete,
    onMoveToList,
    onMoveToBoard,
  }: Props = $props();

  let lightboxOpen = $state(false);
  let moveOpen = $state(false);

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

  function openLightbox(e: MouseEvent | KeyboardEvent) {
    e.stopPropagation();
    lightboxOpen = true;
  }

  function getInitials(name: string | null | undefined): string {
    if (!name) return '?';
    const trimmed = name.trim();
    if (!trimmed) return '?';
    const parts = trimmed.split(/\s+/);
    if (parts.length === 1) return parts[0]!.charAt(0).toUpperCase();
    return (parts[0]!.charAt(0) + parts[parts.length - 1]!.charAt(0)).toUpperCase();
  }

  // Deterministic color for avatar fallback (hash-based, no runtime dep).
  function avatarBg(seed: string): string {
    const palette = [
      '#3b82f6', '#10b981', '#f97316', '#8b5cf6',
      '#ec4899', '#14b8a6', '#f43f5e', '#64748b',
    ];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) & 0xffffffff;
    }
    return palette[Math.abs(hash) % palette.length]!;
  }

  const priorityAccent = $derived(card.priority ? PRIORITY_ACCENT[card.priority] : null);
  const hasLabels = $derived((card.labels?.length ?? 0) > 0);
  const hasCover = $derived(!!card.cover);
  const attachmentCount = $derived(card.attachment_count ?? 0);
  const commentCount = $derived(card.comment_count ?? 0);
  const coverThumbUrl = $derived(card.cover ? resolveThumbUrl(card.cover) : '');
  const coverFullUrl = $derived(card.cover ? resolveFullUrl(card.cover) : '');
  const authorName = $derived(card.created_by_name ?? 'Pengguna');
  const authorPhoto = $derived(card.created_by_photo ?? null);
  const authorInitials = $derived(getInitials(card.created_by_name));
  const authorFallbackBg = $derived(avatarBg(card.created_by ?? 'unknown'));
</script>

<div
  class="group relative flex flex-col overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-black/[0.06] transition-all hover:ring-brand-300 hover:shadow-md cursor-pointer {priorityAccent ? `border-l-[3px] ${priorityAccent.border}` : ''}"
  onclick={onOpenDetail}
  onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenDetail(); } }}
  role="button"
  tabindex="0"
  aria-label="Buka detail kartu: {card.title}"
>
  <!-- Tombol aksi ✏️ — absolute pojok kanan atas, muncul saat hover -->
  <CardActionsMenu
    onEdit={onEdit}
    onArchive={onArchive}
    onDelete={onDelete}
    onOpenMove={() => (moveOpen = true)}
    canUpdate={canUpdate}
    canArchive={canArchive}
    canDelete={canDelete}
    canMove={canMove}
    hasOtherLists={otherLists.length > 0}
    hasOtherBoards={otherBoards.length > 0}
  />
  <!-- Cover image: klik gambar = buka zoom (stopPropagation). Klik area lain
       di card tetap buka detail. Gunakan canonical_url utuh agar proporsional. -->
  {#if hasCover && card.cover}
    <button
      type="button"
      class="block h-36 w-full overflow-hidden bg-slate-100 p-0 focus:outline-none focus:ring-2 focus:ring-brand-400"
      onclick={openLightbox}
      aria-label="Perbesar gambar kartu: {card.title}"
      title="Klik untuk memperbesar gambar"
    >
      <img
        src={coverThumbUrl}
        alt=""
        class="block h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
        loading="lazy"
      />
    </button>
  {/if}

  <div class="flex flex-col gap-1.5 px-3 py-2">
    <!-- Label chips dengan nama — w-16 fixed, text-[10px] uppercase, truncate -->
    {#if hasLabels}
      <div class="flex flex-wrap gap-1">
        {#each card.labels ?? [] as label (label.id)}
          {@const style = getLabelStyle(label.color)}
          <span
            class="inline-flex h-5 w-16 items-center rounded px-1.5 text-[10px] font-semibold uppercase tracking-wide"
            style="background-color: {style.backgroundColor}; color: {style.color};"
            title={label.name}
            aria-label="Label: {label.name}"
          >
            <span class="truncate">{label.name}</span>
          </span>
        {/each}
      </div>
    {/if}

    <!-- Title -->
    <div class="min-w-0 flex-1 text-left">
      <h4 class="break-words text-sm font-medium text-slate-900 pr-6">{card.title}</h4>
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

    <!-- Author (pembuat kartu): avatar 20px + nama -->
    <div class="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
      {#if authorPhoto}
        <img
          src={authorPhoto}
          alt=""
          class="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
          loading="lazy"
          referrerpolicy="no-referrer"
        />
      {:else}
        <span
          class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white"
          style="background-color: {authorFallbackBg};"
          aria-hidden="true"
        >{authorInitials}</span>
      {/if}
      <span class="truncate">{authorName}</span>
    </div>
  </div>
</div>

{#if card.cover}
  <ImagePreviewLightbox
    open={lightboxOpen}
    url={coverFullUrl}
    title={card.title}
    onClose={() => (lightboxOpen = false)}
  />
{/if}

<MoveCardModal
  open={moveOpen}
  cardTitle={card.title}
  currentBoardId={currentBoardId}
  currentBoardName={currentBoardName}
  currentListId={card.list_id}
  currentListName={currentListName}
  currentPosition={currentPosition}
  currentListCardCount={currentListCardCount}
  otherLists={otherLists}
  otherBoards={otherBoards}
  onClose={() => (moveOpen = false)}
  onMoveToList={(listId, pos) => onMoveToList?.(listId, pos)}
  onMoveToBoard={(boardId, listId, pos) => onMoveToBoard?.(boardId, listId, pos)}
/>
