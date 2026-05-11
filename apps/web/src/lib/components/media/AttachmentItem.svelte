<script lang="ts">
  import AttachmentPreview from './AttachmentPreview.svelte';
  import AttachmentStatusBadge from './AttachmentStatusBadge.svelte';
  import AttachmentActionsMenu from './AttachmentActionsMenu.svelte';
  import { formatBytes } from '$lib/utils/format-bytes.js';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    attachment: AttachmentItem;
    canDelete: boolean;
    isCover?: boolean;
    onOpen: (attachment: AttachmentItem) => void;
    onCopyLink: (attachment: AttachmentItem) => void;
    onDelete: (attachment: AttachmentItem) => void;
    onSetAsCover?: (attachment: AttachmentItem) => void;
  }
  let { attachment, canDelete, isCover = false, onOpen, onCopyLink, onDelete, onSetAsCover }: Props = $props();
</script>

<div class="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-3 {isCover ? 'ring-2 ring-brand-300' : ''}">
  <button
    type="button"
    class="block w-full cursor-zoom-in overflow-hidden rounded-lg"
    onclick={() => onOpen(attachment)}
    aria-label="Pratinjau lampiran {attachment.filename}"
  >
    <AttachmentPreview {attachment} size="md" alt={attachment.filename} />
  </button>
  <div class="flex items-start justify-between gap-2">
    <div class="min-w-0">
      <p class="truncate text-sm font-medium text-stone-800" title={attachment.filename}>
        {attachment.filename}
      </p>
      <p class="text-xs text-stone-500">
        {formatBytes(attachment.size_bytes)}
        {#if isCover}<span class="ml-1 text-brand-600">· Cover</span>{/if}
      </p>
    </div>
    <div class="flex items-center gap-1">
      <AttachmentStatusBadge {attachment} />
      <AttachmentActionsMenu
        {attachment}
        {canDelete}
        {isCover}
        onOpen={() => onOpen(attachment)}
        onCopyLink={() => onCopyLink(attachment)}
        onDelete={() => onDelete(attachment)}
        onSetAsCover={onSetAsCover ? () => onSetAsCover(attachment) : undefined}
      />
    </div>
  </div>
  {#if attachment.upload_status === 'failed_final'}
    <p class="rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-700">
      Gambar gagal diproses. Sumber sementara masih tersedia.
    </p>
  {/if}
</div>
