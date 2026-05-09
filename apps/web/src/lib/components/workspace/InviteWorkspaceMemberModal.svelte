<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import Button from '../common/Button.svelte';
  import WorkspaceMemberRoleSelect from './WorkspaceMemberRoleSelect.svelte';
  import WorkspaceAccessScopeSelect from './WorkspaceAccessScopeSelect.svelte';
  import Select from '../common/Select.svelte';
  import { workspaceStore } from '$lib/stores/workspace-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';

  interface Props {
    open: boolean;
    workspaceId: string;
    onClose: () => void;
    onInvited?: () => void;
  }

  let { open, workspaceId, onClose, onInvited }: Props = $props();

  let email = $state('');
  let role = $state<'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest'>(
    'member',
  );
  let accessScope = $state<'full_workspace' | 'assigned_boards_only'>(
    'full_workspace',
  );
  let expiresInDays = $state('7');
  let submitting = $state(false);
  let errorMessage = $state<string | null>(null);
  let emailError = $state<string | null>(null);

  $effect(() => {
    // Tamu Terbatas otomatis assigned_boards_only.
    if (role === 'limited_guest') {
      accessScope = 'assigned_boards_only';
    }
  });

  function reset() {
    email = '';
    role = 'member';
    accessScope = 'full_workspace';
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
      await workspaceStore.inviteWorkspaceMember(workspaceId, {
        email: trimmed,
        role: role as 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest',
        access_scope:
          role === 'limited_guest' ? 'assigned_boards_only' : accessScope,
        expires_in_days: days,
      });
      toastStore.success('Undangan berhasil dibuat.');
      onInvited?.();
      reset();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        errorMessage = err.friendlyMessage;
      } else {
        errorMessage = 'Gagal membuat undangan. Silakan coba lagi.';
      }
      submitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Undang Anggota ke Ruang Kerja"
  description="Undangan hanya dapat diterima oleh pengguna dengan email yang sama."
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
      forId="invite-email"
      required
      error={emailError}
    >
      <TextInput
        id="invite-email"
        bind:value={email}
        type="email"
        placeholder="orang@example.com"
        maxlength={254}
        invalid={emailError !== null}
      />
    </FormField>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField label="Peran" forId="invite-role">
        <WorkspaceMemberRoleSelect
          id="invite-role"
          bind:value={role}
          onChange={(v) =>
            (role = v as 'admin' | 'manager' | 'member' | 'viewer' | 'limited_guest')}
        />
      </FormField>

      <FormField
        label="Cakupan akses"
        forId="invite-scope"
        hint={role === 'limited_guest'
          ? 'Tamu Terbatas terkunci ke "Hanya Papan yang Diberikan".'
          : undefined}
      >
        <WorkspaceAccessScopeSelect
          id="invite-scope"
          bind:value={accessScope}
          onChange={(v) =>
            (accessScope = v as 'full_workspace' | 'assigned_boards_only')}
          lockedToAssignedOnly={role === 'limited_guest'}
        />
      </FormField>
    </div>

    <FormField
      label="Masa berlaku undangan"
      forId="invite-expiry"
      hint="Antara 1 dan 90 hari."
    >
      <Select
        id="invite-expiry"
        bind:value={expiresInDays}
        options={[
          { value: '3', label: '3 hari' },
          { value: '7', label: '7 hari' },
          { value: '14', label: '14 hari' },
          { value: '30', label: '30 hari' },
        ]}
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
      {submitting ? 'Memproses...' : 'Kirim Undangan'}
    </Button>
  {/snippet}
</Modal>
