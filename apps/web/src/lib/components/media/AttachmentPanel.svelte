<script lang="ts">
  import { onMount } from 'svelte';
  import AttachmentGrid from './AttachmentGrid.svelte';
  import AttachmentLightbox from './AttachmentLightbox.svelte';
  import AttachmentUploader from './AttachmentUploader.svelte';
  import LoadingState from '../common/LoadingState.svelte';
  import EmptyState from '../common/EmptyState.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import { mediaStore, type CardAttachmentsState } from '$lib/stores/media-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { formatBytes } from '$lib/utils/format-bytes.js';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    cardId: string;
    currentUserId: string | null;
    coverAttachmentId?: string | null;
    onSetAsCover?: (attachment: AttachmentItem) => void;
  }
  let { cardId, currentUserId, coverAttachmentId = null, onSetAsCover }: Props = $props();

  let panelState = $state<CardAttachmentsState>({
    loading: false,
    loaded: false,
    items: [],
    can_upload: false,
    can_moderate: false,
    error: null,
    uploading: [],
  });

  let lightboxItem = $state<AttachmentItem | null>(null);
  let deleteTarget = $state<AttachmentItem | null>(null);
  let deletingBusy = $state(false);

  onMount(() => {
    const unsub = mediaStore.subscribe((snap) => {
      const next = snap.byCard[cardId];
      if (next) panelState = next;
    });
    return () => unsub();
  });

  $effect(() => {
    if (cardId) {
      void mediaStore.load(cardId);
    }
  });

  async function handleCopyLink(attachment: AttachmentItem): Promise<void> {
    const url = attachment.canonical_url;
    if (!url) {
      toastStore.error('Tautan belum tersedia.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toastStore.success('Tautan berhasil disalin.');
    } catch {
      toastStore.error('Gagal menyalin tautan.');
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!deleteTarget) return;
    deletingBusy = true;
    try {
      await mediaStore.delete(cardId, deleteTarget);
      toastStore.success('Lampiran berhasil dihapus.');
      deleteTarget = null;
    } catch {
      toastStore.error('Gagal menghapus lampiran.');
    } finally {
      deletingBusy = false;
    }
  }
</script>

<div class="flex flex-col gap-3">
  <header class="flex items-center justify-between gap-3">
    <h3 class="text-sm font-semibold text-slate-800">Lampiran</h3>
    {#if panelState.loaded}
      <span class="text-xs text-slate-500">{panelState.items.length} berkas</span>
    {/if}
  </header>

  {#if panelState.can_upload}
    <AttachmentUploader {cardId} />
  {:else}
    <p class="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
      Anda tidak memiliki izin untuk mengunggah lampiran di kartu ini.
    </p>
  {/if}

  {#if panelState.uploading.length > 0}
    <ul class="flex flex-col gap-2">
      {#each panelState.uploading as upload (upload.id)}
        <li
          class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm"
        >
          <div class="flex min-w-0 items-center gap-2">
            <img
              src={upload.local_preview_url}
              alt="Pratinjau {upload.filename}"
              class="h-10 w-10 rounded object-cover"
              loading="lazy"
            />
            <div class="min-w-0">
              <p class="truncate text-sm text-slate-700">{upload.filename}</p>
              <p class="text-xs text-slate-500">
                {formatBytes(upload.size_bytes)}
              </p>
            </div>
          </div>
          <span
            class="text-xs {upload.progress === 'failed' ? 'text-rose-600' : 'text-slate-500'}"
          >
            {upload.progress === 'failed'
              ? (upload.error_message ?? 'Gagal mengunggah lampiran.')
              : 'Mengunggah...'}
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  {#if panelState.loading && !panelState.loaded}
    <LoadingState label="Memuat lampiran..." />
  {:else if panelState.error && !panelState.loaded}
    <p class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
      {panelState.error}
    </p>
  {:else if panelState.items.length === 0 && panelState.uploading.length === 0}
    <EmptyState
      title="Belum ada lampiran"
      body="Unggah gambar dari berkas atau kamera untuk memulai."
    />
  {:else}
    <AttachmentGrid
      attachments={panelState.items}
      canModerate={panelState.can_moderate}
      {currentUserId}
      {coverAttachmentId}
      onOpen={(a) => (lightboxItem = a)}
      onCopyLink={handleCopyLink}
      onDelete={(a) => (deleteTarget = a)}
      {onSetAsCover}
    />
  {/if}
</div>

<AttachmentLightbox
  open={lightboxItem !== null}
  attachment={lightboxItem}
  onClose={() => (lightboxItem = null)}
/>

<ConfirmDialog
  open={deleteTarget !== null}
  title="Hapus lampiran"
  message="Lampiran yang dihapus tidak dapat dibatalkan dari tampilan kartu. Lanjutkan?"
  confirmLabel="Hapus"
  danger
  busy={deletingBusy}
  onConfirm={handleConfirmDelete}
  onCancel={() => (deleteTarget = null)}
/>
