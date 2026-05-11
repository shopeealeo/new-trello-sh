<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import Select from '../common/Select.svelte';
  import Button from '../common/Button.svelte';
  import BoardMemberRoleSelect from './BoardMemberRoleSelect.svelte';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    boardId: string;
    onClose: () => void;
    onInvited?: () => void;
  }

  let { open, boardId, onClose, onInvited }: Props = $props();

  let email = $state('');
  let role = $state<'board_admin' | 'manager' | 'editor' | 'commenter' | 'viewer' | 'external_client'>(
    'editor',
  );
  let expiresInDays = $state('7');
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);
  let emailError = $state<string | null>(null);

  function reset() {
    email = '';
    role = 'editor';
    expiresInDays = '7';
    submitting = false;
    errorMessage = null;
    emailError = null;
  }

  function handleClose() {
    if (submitting) return;
    reset();
    onClose();
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  async function handleSubmit() {
    emailError = null;
    errorMessage = null;
    const trimmed = email.trim().toLowerCase();
    if (!emailPattern.test(trimmed)) {
      emailError = 'Format email tidak valid.';
      return;
    }
    const days = Number.parseInt(expiresInDays, 10);
    if (!Number.isFinite(days) || days < 1 || days > 90) {
      errorMessage = 'Masa berlaku undangan harus antara 1 dan 90 hari.';
      return;
    }
    submitting = true;
    try {
      await boardStore.inviteBoardMember(boardId, {
        email: trimmed,
        role: role as 'board_admin' | 'manager' | 'editor' | 'commenter' | 'viewer' | 'external_client',
        permissions_json: null,
        expires_in_days: days,
      });
      toastStore.success('Undangan papan berhasil dibuat.');
      onInvited?.();
      reset();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'FORBIDDEN') {
          errorMessage = 'Anda tidak memiliki izin untuk mengundang anggota ke papan.';
        } else {
          errorMessage = err.friendlyMessage;
        }
      } else {
        errorMessage = 'Gagal membuat undangan papan. Silakan coba lagi.';
      }
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Undang Anggota ke Papan"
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
      label="Alamat email"
      forId="invite-board-email"
      required
      error={emailError}
    >
      <TextInput
        id="invite-board-email"
        bind:value={email}
        type="email"
        placeholder="orang@example.com"
        maxlength={254}
        invalid={emailError !== null}
      />
    </FormField>

    <FormField label="Peran papan" forId="invite-board-role">
      <BoardMemberRoleSelect
        id="invite-board-role"
        bind:value={role}
        onChange={(v) =>
          (role = v as 'board_admin' | 'manager' | 'editor' | 'commenter' | 'viewer' | 'external_client')}
      />
    </FormField>

    <FormField
      label="Masa berlaku undangan"
      forId="invite-board-expiry"
      hint="Antara 1 dan 90 hari."
    >
      <Select
        id="invite-board-expiry"
        bind:value={expiresInDays}
        options={[
          { value: '3', label: '3 hari' },
          { value: '7', label: '7 hari' },
          { value: '14', label: '14 hari' },
          { value: '30', label: '30 hari' },
        ]}
      />
    </FormField>

    <p class="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
      Izin khusus per undangan akan tersedia melalui editor izin papan setelah
      undangan diterima.
    </p>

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
      {submitting ? 'Memproses...' : 'Kirim Undangan'}
    </Button>
  {/snippet}
</Modal>
