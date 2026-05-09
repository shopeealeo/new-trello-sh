<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import TextArea from '../common/TextArea.svelte';
  import Button from '../common/Button.svelte';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    onClose: () => void;
    onCreated?: (workspaceId: string) => void;
  }

  let { open, onClose, onCreated }: Props = $props();

  let name = $state('');
  let description = $state('');
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);
  let nameError = $state<string | null>(null);

  function reset() {
    name = '';
    description = '';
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
    if (trimmed.length < 2) {
      nameError = 'Nama ruang kerja wajib diisi minimal 2 karakter.';
      return;
    }
    submitting = true;
    try {
      const result = await workspaceStore.createWorkspace({
        name: trimmed,
        description: description.trim() ? description.trim() : null,
      });
      toastStore.success('Ruang kerja berhasil dibuat.');
      // Refresh sesi agar sidebar memuat ruang kerja baru.
      await sessionStore.refresh();
      const newId = result.workspace.id;
      onCreated?.(newId);
      reset();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        errorMessage = err.friendlyMessage;
      } else {
        errorMessage = 'Gagal membuat ruang kerja. Silakan coba lagi.';
      }
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Buat Ruang Kerja Baru"
  description="Ruang kerja hanya dapat dibuat oleh Akun Master."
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
      label="Nama ruang kerja"
      forId="workspace-name"
      required
      error={nameError}
    >
      <TextInput
        id="workspace-name"
        bind:value={name}
        placeholder="Contoh: Studio Desain"
        maxlength={80}
        invalid={nameError !== null}
      />
    </FormField>

    <FormField
      label="Deskripsi"
      forId="workspace-description"
      hint="Opsional. Jelaskan tujuan ruang kerja dalam 1–2 kalimat."
    >
      <TextArea
        id="workspace-description"
        bind:value={description}
        maxlength={500}
        rows={3}
        placeholder="Deskripsi singkat ruang kerja."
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
    <Button
      variant="primary"
      onclick={handleSubmit}
      disabled={submitting}
    >
      {submitting ? 'Memproses...' : 'Buat Ruang Kerja'}
    </Button>
  {/snippet}
</Modal>
