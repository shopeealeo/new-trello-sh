<script lang="ts">
  import Badge from '../common/Badge.svelte';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    attachment: AttachmentItem;
  }
  let { attachment }: Props = $props();

  const config = $derived.by(() => {
    switch (attachment.upload_status) {
      case 'available_imgbb':
      case 'available_imagekit':
        return { tone: 'success' as const, label: 'Sumber final' };
      case 'available_r2':
        // Jika canonical belum siap tapi R2 tersimpan, itu "Sementara".
        return { tone: 'warning' as const, label: 'Sementara' };
      case 'pending':
        return { tone: 'warning' as const, label: 'Diproses' };
      case 'failed_final':
        return { tone: 'danger' as const, label: 'Gagal' };
      case 'deleted':
        return { tone: 'neutral' as const, label: 'Terhapus' };
      default:
        return { tone: 'neutral' as const, label: 'Diproses' };
    }
  });
</script>

<Badge tone={config.tone}>{config.label}</Badge>
