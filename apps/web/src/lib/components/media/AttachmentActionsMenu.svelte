<script lang="ts">
  import DropdownMenu from '../common/DropdownMenu.svelte';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    attachment: AttachmentItem;
    canDelete: boolean;
    isCover?: boolean;
    onOpen: () => void;
    onCopyLink: () => void;
    onDelete: () => void;
    onSetAsCover?: () => void;
  }
  let { attachment, canDelete, isCover = false, onOpen, onCopyLink, onDelete, onSetAsCover }: Props = $props();

  const isImage = $derived(attachment.mime_type?.startsWith('image/') ?? false);

  const items = $derived(
    [
      { id: 'open', label: 'Buka', onSelect: onOpen },
      ...(isImage && onSetAsCover
        ? [
            {
              id: 'cover',
              label: isCover ? 'Cover kartu saat ini' : 'Jadikan cover kartu',
              onSelect: onSetAsCover,
              disabled: isCover,
            },
          ]
        : []),
      {
        id: 'copy',
        label: 'Salin tautan',
        onSelect: onCopyLink,
        disabled: !attachment.canonical_url,
      },
      ...(canDelete
        ? [
            {
              id: 'delete',
              label: 'Hapus lampiran',
              onSelect: onDelete,
              danger: true,
            },
          ]
        : []),
    ],
  );
</script>

<DropdownMenu {items} ariaLabel="Tindakan lampiran" />
