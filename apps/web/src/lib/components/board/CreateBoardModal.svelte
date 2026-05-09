<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import TextArea from '../common/TextArea.svelte';
  import Button from '../common/Button.svelte';
  import BoardVisibilitySelect from './BoardVisibilitySelect.svelte';
  import { boardStore } from '$lib/stores/board-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    workspaceId: string;
    onClose: () => void;
    onCreated?: (boardId: string) => void;
  }

  let { open, workspaceId, onClose, onCreated }: Props = $props();

  let name = $state('');
  let description = $state('');
  let visibility = $state<'workspace' | 'private' | 'assigned_only'>(
    'workspace',
  );
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);
  let nameError = $state<string | null>(null);

  function reset() {
    name = '';
    description = '';
    visibility = 'workspace';
    submitting = false;
    errorMessage = null;
    nameError = null;
  }

  function handleClose() {
    if (submitting) return;
    reset();
    onClose();
  }

  async function handleSubmit() {
    nameError = null;
    errorMessage = null;
    const trimmed = name.trim();
    if (trimmed.length < 1) {
      nameError = 'Nama papan wajib diisi.';
      return;
    }
    submitting = true;
    try {
      const result = await boardStore.createBoard(workspaceId, {
        name: trimmed,
        description: description.trim() ? description.trim() : null,
        visibility,
        position: null,
      });
      toastStore.success('Papan berhasil dibuat.');
      await sessionStore.refresh();
      onCreated?.(result.board.id);
      reset();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'FORBIDDEN') {
          errorMessage = 'Anda tidak memiliki izin untuk membuat papan.';
        } else {
          errorMessage = err.friendlyMessage;
        }
      } else {
        errorMessage = 'Gagal membuat papan. Silakan coba lagi.';
      }
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Buat Papan Baru"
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
    <FormField
      label="Nama papan"
      forId="board-name"
      required
      error={nameError}
    >
      <TextInput
        id="board-name"
        bind:value={name}
        placeholder="Contoh: Proyek Rebranding"
        maxlength={120}
        invalid={nameError !== null}
      />
    </FormField>

    <FormField label="Deskripsi" forId="board-description">
      <TextArea
        id="board-description"
        bind:value={description}
        maxlength={500}
        rows={3}
      />
    </FormField>

    <FormField
      label="Visibilitas"
      forId="board-visibility"
      hint="Ruang Kerja = semua anggota ruang kerja. Privat = hanya yang diundang. Terbatas = sesuai cakupan akses anggota."
    >
      <BoardVisibilitySelect
        id="board-visibility"
        bind:value={visibility}
        onChange={(v) =>
          (visibility = v as 'workspace' | 'private' | 'assigned_only')}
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
      {submitting ? 'Memproses...' : 'Buat Papan'}
    </Button>
  {/snippet}
</Modal>
