<script lang="ts">
  import DropdownMenu from '../common/DropdownMenu.svelte';

  interface Props {
    canEdit: boolean;
    canDelete: boolean;
    onEdit: () => void;
    onDelete: () => void;
  }

  let { canEdit, canDelete, onEdit, onDelete }: Props = $props();

  const items = $derived(
    [
      canEdit ? { id: 'edit', label: 'Ubah', onSelect: onEdit } : null,
      canDelete
        ? { id: 'delete', label: 'Hapus', onSelect: onDelete, danger: true }
        : null,
    ].filter(Boolean) as {
      id: string;
      label: string;
      onSelect: () => void;
      danger?: boolean;
    }[],
  );
</script>

{#if items.length > 0}
  <DropdownMenu items={items} ariaLabel="Aksi komentar" />
{/if}
