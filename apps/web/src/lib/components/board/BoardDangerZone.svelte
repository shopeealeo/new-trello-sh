<script lang="ts">
  import Button from '../common/Button.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import type { BoardDetail } from '$lib/api/board-api.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    board: BoardDetail;
    canArchive: boolean;
    canRestore: boolean;
    canDelete: boolean;
    onDeleted?: () => void;
  }

  let { board, canArchive, canRestore, canDelete, onDeleted }: Props = $props();

  type ActionKey = 'archive' | 'restore' | 'delete' | null;
  let pending = $state<ActionKey>(null);
  let busy = $state(false);

  const messages: Record<Exclude<ActionKey, null>, { title: string; message: string; confirmLabel: string; danger: boolean }> = {
    archive: {
      title: 'Arsipkan Papan',
      message:
        'Papan yang diarsipkan tetap dapat dibaca namun tidak dapat diubah hingga dipulihkan.',
      confirmLabel: 'Arsipkan',
      danger: false,
    },
    restore: {
      title: 'Pulihkan Papan',
      message: 'Papan akan kembali aktif dan dapat diubah oleh anggota.',
      confirmLabel: 'Pulihkan',
      danger: false,
    },
    delete: {
      title: 'Hapus Papan',
      message:
        'Papan akan dihapus dan tidak lagi muncul di daftar. Tindakan ini dapat memengaruhi akses anggota. Pastikan Anda memahami konsekuensinya.',
      confirmLabel: 'Hapus',
      danger: true,
    },
  };

  async function execute() {
    if (!pending) return;
    busy = true;
    try {
      if (pending === 'archive') {
        await boardStore.archiveBoard(board.id, board.server_revision);
        toastStore.success('Papan berhasil diarsipkan.');
      } else if (pending === 'restore') {
        await boardStore.restoreBoard(board.id, board.server_revision);
        toastStore.success('Papan berhasil dipulihkan.');
      } else if (pending === 'delete') {
        await boardStore.deleteBoard(board.id, board.server_revision);
        toastStore.success('Papan berhasil dihapus.');
        onDeleted?.();
      }
      pending = null;
    } catch (err) {
      toastStore.error(
        err instanceof ApiClientError
          ? err.friendlyMessage
          : 'Gagal memproses tindakan. Silakan coba lagi.',
      );
    } finally {
      busy = false;
    }
  }

  const isArchived = $derived(board.archived_at !== null);
</script>

<section class="flex flex-col gap-4 rounded-xl border border-rose-200 bg-rose-50/40 p-5">
  <div>
    <h3 class="text-base font-semibold text-rose-800">Zona Bahaya</h3>
    <p class="mt-1 text-sm text-rose-700">
      Tindakan di bawah dapat memengaruhi akses anggota. Pastikan Anda memahami konsekuensinya.
    </p>
  </div>

  <div class="flex flex-wrap gap-2">
    {#if canArchive && !isArchived}
      <Button variant="secondary" onclick={() => (pending = 'archive')}>
        Arsipkan Papan
      </Button>
    {/if}
    {#if canRestore && isArchived}
      <Button variant="secondary" onclick={() => (pending = 'restore')}>
        Pulihkan Papan
      </Button>
    {/if}
    {#if canDelete}
      <Button variant="danger" onclick={() => (pending = 'delete')}>
        Hapus Papan
      </Button>
    {/if}
  </div>
</section>

{#if pending}
  <ConfirmDialog
    open={pending !== null}
    title={messages[pending].title}
    message={messages[pending].message}
    confirmLabel={messages[pending].confirmLabel}
    danger={messages[pending].danger}
    busy={busy}
    onCancel={() => (busy ? undefined : (pending = null))}
    onConfirm={execute}
  />
{/if}
