<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import TextArea from '../common/TextArea.svelte';
  import Button from '../common/Button.svelte';
  import BoardVisibilitySelect from './BoardVisibilitySelect.svelte';
  import BoardBackgroundPicker from './BoardBackgroundPicker.svelte';
  import type { BoardDetail } from '$lib/api/board-api.js';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    board: BoardDetail;
    onClose: () => void;
    onSaved?: () => void;
  }

  let { open, board, onClose, onSaved }: Props = $props();

  let name = $state('');
  let description = $state('');
  let visibility = $state<'workspace' | 'private' | 'assigned_only'>(
    'workspace',
  );
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);

  $effect(() => {
    if (open) {
      name = board.name;
      description = board.description ?? '';
      visibility = board.visibility;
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
    if (trimmed.length < 1) {
      errorMessage = 'Nama papan wajib diisi.';
      return;
    }
    submitting = true;
    try {
      await boardStore.updateBoard(board.id, {
        expected_revision: board.server_revision,
        name: trimmed,
        description: description.trim() ? description.trim() : null,
        visibility,
      });
      toastStore.success('Papan berhasil diperbarui.');
      onSaved?.();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'CONFLICT') {
          errorMessage =
            'Papan sudah diperbarui oleh pengguna lain. Muat ulang data terbaru.';
        } else {
          errorMessage = err.friendlyMessage;
        }
      } else {
        errorMessage = 'Gagal memperbarui papan. Silakan coba lagi.';
      }
    } finally {
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Ubah Papan"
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
    <FormField label="Nama papan" forId="edit-board-name" required>
      <TextInput id="edit-board-name" bind:value={name} maxlength={120} />
    </FormField>
    <FormField label="Deskripsi" forId="edit-board-description">
      <TextArea
        id="edit-board-description"
        bind:value={description}
        maxlength={500}
        rows={3}
      />
    </FormField>
    <FormField label="Visibilitas" forId="edit-board-visibility">
      <BoardVisibilitySelect
        id="edit-board-visibility"
        bind:value={visibility}
        onChange={(v) =>
          (visibility = v as 'workspace' | 'private' | 'assigned_only')}
      />
    </FormField>

    <!-- Board Background Picker -->
    <div class="border-t border-slate-100 pt-4">
      <BoardBackgroundPicker board={board} onSaved={onSaved} />
    </div>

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
