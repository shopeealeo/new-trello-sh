<script lang="ts">
  import Button from '../common/Button.svelte';
  import ConfirmDialog from '../common/ConfirmDialog.svelte';
  import type { WorkspaceDetail } from '$lib/api/workspace-api.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    workspace: WorkspaceDetail;
    canArchive: boolean;
    canRestore: boolean;
    canDelete: boolean;
    onDeleted?: () => void;
  }

  let { workspace, canArchive, canRestore, canDelete, onDeleted }: Props = $props();

  type ActionKey = 'archive' | 'restore' | 'delete' | null;
  let pending = $state<ActionKey>(null);
  let busy = $state(false);

  const messages: Record<Exclude<ActionKey, null>, { title: string; message: string; confirmLabel: string; danger: boolean }> = {
    archive: {
      title: 'Arsipkan Ruang Kerja',
      message:
        'Ruang kerja yang diarsipkan tetap dapat dilihat namun tidak dapat diubah hingga dipulihkan. Tindakan ini dapat memengaruhi akses anggota.',
      confirmLabel: 'Arsipkan',
      danger: false,
    },
    restore: {
      title: 'Pulihkan Ruang Kerja',
      message: 'Ruang kerja akan kembali aktif dan dapat diubah oleh anggota.',
      confirmLabel: 'Pulihkan',
      danger: false,
    },
    delete: {
      title: 'Hapus Ruang Kerja',
      message:
        'Ruang kerja akan dihapus dan tidak lagi muncul di daftar. Tindakan ini dapat memengaruhi akses anggota. Pastikan Anda memahami konsekuensinya.',
      confirmLabel: 'Hapus',
      danger: true,
    },
  };

  async function execute() {
    if (!pending) return;
    busy = true;
    try {
      if (pending === 'archive') {
        await workspaceStore.archiveWorkspace(
          workspace.id,
          workspace.server_revision,
        );
        toastStore.success('Ruang kerja berhasil diarsipkan.');
      } else if (pending === 'restore') {
        await workspaceStore.restoreWorkspace(
          workspace.id,
          workspace.server_revision,
        );
        toastStore.success('Ruang kerja berhasil dipulihkan.');
      } else if (pending === 'delete') {
        await workspaceStore.deleteWorkspace(
          workspace.id,
          workspace.server_revision,
        );
        toastStore.success('Ruang kerja berhasil dihapus.');
      }
      await sessionStore.refresh();
      pending = null;
      onDeleted?.();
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

  const isArchived = $derived(workspace.archived_at !== null);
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
        Arsipkan Ruang Kerja
      </Button>
    {/if}
    {#if canRestore && isArchived}
      <Button variant="secondary" onclick={() => (pending = 'restore')}>
        Pulihkan Ruang Kerja
      </Button>
    {/if}
    {#if canDelete}
      <Button variant="danger" onclick={() => (pending = 'delete')}>
        Hapus Ruang Kerja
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
