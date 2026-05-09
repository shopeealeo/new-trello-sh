<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import TextArea from '../common/TextArea.svelte';
  import Button from '../common/Button.svelte';
  import type { WorkspaceDetail } from '$lib/api/workspace-api.js';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    workspace: WorkspaceDetail;
    onClose: () => void;
    onSaved?: () => void;
  }

  let { open, workspace, onClose, onSaved }: Props = $props();

  let name = $state('');
  let description = $state('');
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);

  $effect(() => {
    if (open) {
      name = workspace.name;
      description = workspace.description ?? '';
      errorMessage = null;
    }
  });

  function handleClose() {
    if (submitting) return;
    onClose();
  }

  async function handleSubmit() {
    errorMessage = null;
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      errorMessage = 'Nama ruang kerja wajib diisi minimal 2 karakter.';
      return;
    }
    submitting = true;
    try {
      await workspaceStore.updateWorkspace(workspace.id, {
        expected_revision: workspace.server_revision,
        name: trimmed,
        description: description.trim() ? description.trim() : null,
      });
      toastStore.success('Ruang kerja berhasil diperbarui.');
      await sessionStore.refresh();
      onSaved?.();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'CONFLICT') {
          errorMessage =
            'Ruang kerja sudah diperbarui oleh pengguna lain. Muat ulang data terbaru.';
        } else {
          errorMessage = err.friendlyMessage;
        }
      } else {
        errorMessage = 'Gagal memperbarui ruang kerja. Silakan coba lagi.';
      }
    } finally {
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Ubah Ruang Kerja"
  size="md"
  onClose={handleClose}
>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      handleSubmit();
    }}
    class="flex flex-col gap-4"
  >
    <FormField label="Nama ruang kerja" forId="edit-workspace-name" required>
      <TextInput id="edit-workspace-name" bind:value={name} maxlength={80} />
    </FormField>
    <FormField label="Deskripsi" forId="edit-workspace-description">
      <TextArea
        id="edit-workspace-description"
        bind:value={description}
        maxlength={500}
        rows={3}
      />
    </FormField>

    {#if errorMessage}
      <p role="alert" class="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-100">
        {errorMessage}
      </p>
    {/if}
  </form>

  {#snippet footer()}
    <Button variant="secondary" onclick={handleClose} disabled={submitting}>
      Batalkan
    </Button>
    <Button variant="primary" onclick={handleSubmit} disabled={submitting}>
      {submitting ? 'Memproses...' : 'Simpan perubahan'}
    </Button>
  {/snippet}
</Modal>
