<script lang="ts">
  import DropdownMenu from '../common/DropdownMenu.svelte';

  interface Props {
    onRename: () => void;
    onArchive: () => void;
    onDelete: () => void;
    canUpdate: boolean;
    canArchive: boolean;
    canDelete: boolean;
  }
  let {
    onRename,
    onArchive,
    onDelete,
    canUpdate,
    canArchive,
    canDelete,
  }: Props = $props();

  const items = $derived(
    [
      canUpdate
        ? { id: 'rename', label: 'Ubah nama daftar', onSelect: onRename }
        : null,
      canArchive
        ? { id: 'archive', label: 'Arsipkan daftar', onSelect: onArchive }
        : null,
      canDelete
        ? { id: 'delete', label: 'Hapus daftar', onSelect: onDelete, danger: true }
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
  <DropdownMenu items={items} ariaLabel="Aksi daftar" />
{/if}
