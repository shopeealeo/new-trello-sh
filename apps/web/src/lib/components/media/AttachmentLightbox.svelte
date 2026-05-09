<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import AttachmentPreview from './AttachmentPreview.svelte';
  import { formatBytes } from '$lib/utils/format-bytes.js';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    open: boolean;
    attachment: AttachmentItem | null;
    onClose: () => void;
  }
  let { open, attachment, onClose }: Props = $props();
</script>

<Modal {open} title={attachment?.filename ?? 'Pratinjau Lampiran'} size="lg" onClose={onClose}>
  <div class="flex flex-col items-center gap-3">
    {#if attachment}
      <AttachmentPreview {attachment} size="lg" />
      <p class="text-xs text-slate-500">
        {attachment.filename} • {formatBytes(attachment.size_bytes)}
      </p>
    {:else}
      <p class="text-sm text-slate-500">Lampiran tidak tersedia.</p>
    {/if}
  </div>
</Modal>
