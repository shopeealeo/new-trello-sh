<script lang="ts">
  import DropdownMenu from '../common/DropdownMenu.svelte';

  interface Props {
    onEdit: () => void;
    onArchive: () => void;
    onDelete: () => void;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
  }
  let {
    onEdit,
    onArchive,
    onDelete,
    canUpdate,
    canArchive,
    canDelete,
  }: Props = $props();

  const items = $derived(
    [
      canUpdate
        ? { id: 'edit', label: 'Ubah kartu', onSelect: onEdit }
        : null,
      canArchive
        ? { id: 'archive', label: 'Arsipkan kartu', onSelect: onArchive }
        : null,
      canDelete
        ? { id: 'delete', label: 'Hapus kartu', onSelect: onDelete, danger: true }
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
  <DropdownMenu items={items} ariaLabel="Aksi kartu" />
{/if}
