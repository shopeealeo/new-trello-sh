<script lang="ts">
  import DropdownMenu from '../common/DropdownMenu.svelte';
  import type { AttachmentItem } from '$lib/api/media-api.js';

  interface Props {
    attachment: AttachmentItem;
    canDelete: boolean;
    onOpen: () => void;
    onCopyLink: () => void;
    onDelete: () => void;
  }
  let { attachment, canDelete, onOpen, onCopyLink, onDelete }: Props = $props();

  const items = $derived(
    [
      { id: 'open', label: 'Buka', onSelect: onOpen },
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
