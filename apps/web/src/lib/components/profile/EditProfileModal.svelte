<script lang="ts">
  import Modal from '../common/Modal.svelte';
  import FormField from '../common/FormField.svelte';
  import TextInput from '../common/TextInput.svelte';
  import Button from '../common/Button.svelte';
  import { sessionStore } from '$lib/stores/session-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { ApiClientError } from '$lib/api/errors.js';
  import {
    updateOwnDisplayName,
    uploadAvatar,
    deleteAvatar,
  } from '$lib/api/profile-api.js';
  import type { SessionUser } from '$lib/api/auth-api.js';

  interface Props {
    open: boolean;
    user: SessionUser;
    onClose: () => void;
  }
  let { open, user, onClose }: Props = $props();

  // Nama tampilan
  let displayName = $state('');
  let nameSubmitting = $state(false);
  let nameError = $state<string | null>(null);
  let nameSuccess = $state<string | null>(null);

  // Avatar
  const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
  const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
  let fileInputRef = $state<HTMLInputElement | null>(null);
  let avatarSubmitting = $state(false);
  let avatarError = $state<string | null>(null);
  let avatarPreviewLocal = $state<string | null>(null);
  let pendingFile = $state<File | null>(null);

  // Reset state saat modal dibuka ulang
  $effect(() => {
    if (open) {
      displayName = user.display_name ?? '';
      nameError = null;
      nameSuccess = null;
      avatarError = null;
      avatarPreviewLocal = null;
      pendingFile = null;
      nameSubmitting = false;
      avatarSubmitting = false;
    }
  });

  function initials(name: string | null, email: string): string {
    const source = (name ?? email).trim();
    if (!source) return '?';
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return (parts[0] ?? '?').slice(0, 1).toUpperCase();
    return ((parts[0] ?? '').slice(0, 1) + (parts[1] ?? '').slice(0, 1)).toUpperCase();
  }

  function closeIfIdle() {
    if (nameSubmitting || avatarSubmitting) return;
    onClose();
  }

  async function handleSaveName() {
    nameError = null;
    nameSuccess = null;
    const trimmed = displayName.trim();
    if (trimmed.length < 1) {
      nameError = 'Nama tampilan tidak boleh kosong.';
      return;
    }
    if (trimmed.length > 80) {
      nameError = 'Nama tampilan maksimal 80 karakter.';
      return;
    }
    if (trimmed === (user.display_name ?? '')) {
      nameSuccess = 'Tidak ada perubahan.';
      return;
    }
    nameSubmitting = true;
    try {
      await updateOwnDisplayName(trimmed);
      await sessionStore.refresh();
      toastStore.success('Nama tampilan berhasil diperbarui.');
      nameSuccess = 'Tersimpan.';
    } catch (err) {
      if (err instanceof ApiClientError) {
        nameError = err.friendlyMessage;
      } else {
        nameError = 'Gagal memperbarui nama. Silakan coba lagi.';
      }
    } finally {
      nameSubmitting = false;
    }
  }

  function triggerFilePicker() {
    fileInputRef?.click();
  }

  function onFilePicked(event: Event) {
    avatarError = null;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) {
      pendingFile = null;
      avatarPreviewLocal = null;
      return;
    }
    if (!ALLOWED_MIME.includes(file.type)) {
      avatarError = 'Tipe foto tidak didukung. Gunakan JPG, PNG, atau WebP.';
      input.value = '';
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      avatarError = 'Ukuran foto melebihi batas 2 MB.';
      input.value = '';
      return;
    }
    // Revoke preview lama
    if (avatarPreviewLocal) URL.revokeObjectURL(avatarPreviewLocal);
    avatarPreviewLocal = URL.createObjectURL(file);
    pendingFile = file;
  }

  function cancelPendingAvatar() {
    if (avatarPreviewLocal) URL.revokeObjectURL(avatarPreviewLocal);
    avatarPreviewLocal = null;
    pendingFile = null;
    if (fileInputRef) fileInputRef.value = '';
  }

  async function handleUploadAvatar() {
    if (!pendingFile) return;
    avatarError = null;
    avatarSubmitting = true;
    try {
      await uploadAvatar(pendingFile);
      await sessionStore.refresh();
      toastStore.success('Foto profil berhasil diperbarui.');
      cancelPendingAvatar();
    } catch (err) {
      if (err instanceof ApiClientError) {
        avatarError = err.friendlyMessage;
      } else {
        avatarError = 'Gagal mengunggah foto. Silakan coba lagi.';
      }
    } finally {
      avatarSubmitting = false;
    }
  }

  async function handleDeleteAvatar() {
    avatarError = null;
    avatarSubmitting = true;
    try {
      await deleteAvatar();
      await sessionStore.refresh();
      toastStore.success('Foto profil dihapus.');
      cancelPendingAvatar();
    } catch (err) {
      if (err instanceof ApiClientError) {
        avatarError = err.friendlyMessage;
      } else {
        avatarError = 'Gagal menghapus foto. Silakan coba lagi.';
      }
    } finally {
      avatarSubmitting = false;
    }
  }
</script>

<Modal
  {open}
  title="Ubah Profil"
  description="Perbarui nama tampilan dan foto profil Anda."
  size="md"
  onClose={closeIfIdle}
>
  <div class="flex flex-col gap-6">
    <!-- Avatar section -->
    <section class="flex items-start gap-4">
      <div class="shrink-0">
        {#if avatarPreviewLocal}
          <img
            src={avatarPreviewLocal}
            alt="Pratinjau foto baru"
            class="h-20 w-20 rounded-full object-cover ring-2 ring-brand-200"
          />
        {:else if user.photo_url}
          <img
            src={user.photo_url}
            alt="Foto profil saat ini"
            referrerpolicy="no-referrer"
            class="h-20 w-20 rounded-full object-cover ring-1 ring-stone-200"
          />
        {:else}
          <span
            class="flex h-20 w-20 items-center justify-center rounded-full bg-brand-100 text-2xl font-semibold text-brand-700 ring-1 ring-stone-200"
            aria-hidden="true"
          >
            {initials(user.display_name, user.email)}
          </span>
        {/if}
      </div>
      <div class="min-w-0 flex-1">
        <h3 class="text-sm font-semibold text-stone-900">Foto Profil</h3>
        <p class="mt-1 text-xs text-stone-500">JPG, PNG, atau WebP. Maksimal 2 MB. Jika dihapus, foto kembali ke bawaan akun Google.</p>

        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          class="hidden"
          bind:this={fileInputRef}
          onchange={onFilePicked}
        />

        <div class="mt-3 flex flex-wrap items-center gap-2">
          {#if pendingFile}
            <Button
              variant="primary"
              onclick={handleUploadAvatar}
              disabled={avatarSubmitting}
            >
              {avatarSubmitting ? 'Mengunggah...' : 'Simpan Foto'}
            </Button>
            <Button
              variant="secondary"
              onclick={cancelPendingAvatar}
              disabled={avatarSubmitting}
            >
              Batal
            </Button>
          {:else}
            <Button
              variant="secondary"
              onclick={triggerFilePicker}
              disabled={avatarSubmitting}
            >
              Pilih Foto Baru
            </Button>
            {#if user.photo_url}
              <Button
                variant="ghost"
                onclick={handleDeleteAvatar}
                disabled={avatarSubmitting}
              >
                {avatarSubmitting ? 'Menghapus...' : 'Hapus Foto'}
              </Button>
            {/if}
          {/if}
        </div>

        {#if avatarError}
          <p role="alert" class="mt-2 text-xs text-rose-600">{avatarError}</p>
        {/if}
      </div>
    </section>

    <hr class="border-stone-100" />

    <!-- Display name section -->
    <section class="flex flex-col gap-3">
      <FormField label="Nama tampilan" forId="profile-display-name" error={nameError}>
        <TextInput
          id="profile-display-name"
          bind:value={displayName}
          maxlength={80}
          placeholder="Nama yang ditampilkan ke anggota lain"
          invalid={nameError !== null}
        />
      </FormField>
      <p class="text-xs text-stone-500">
        Nama ini muncul di kartu, komentar, dan aktivitas yang Anda lakukan.
      </p>
      {#if nameSuccess}
        <p class="text-xs text-emerald-600">{nameSuccess}</p>
      {/if}
      <div>
        <Button
          variant="primary"
          onclick={handleSaveName}
          disabled={nameSubmitting}
        >
          {nameSubmitting ? 'Menyimpan...' : 'Simpan Nama'}
        </Button>
      </div>
    </section>

    <div class="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-500">
      Alamat email <span class="font-medium text-stone-700">{user.email}</span> mengikuti akun Google Anda dan tidak dapat diubah di sini.
    </div>
  </div>

  {#snippet footer()}
    <Button variant="secondary" onclick={closeIfIdle} disabled={nameSubmitting || avatarSubmitting}>
      Tutup
    </Button>
  {/snippet}
</Modal>
