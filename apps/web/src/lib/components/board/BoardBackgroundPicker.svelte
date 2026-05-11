<script lang="ts">
  import Button from '../common/Button.svelte';
  import { boardStore } from '$lib/stores/board-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { uploadBoardBackgroundImage } from '$lib/api/board-api.js';
  import { ApiClientError } from '$lib/api/errors.js';
  import type { BoardBackgroundType, BoardDetail } from '$lib/api/board-api.js';

  interface Props {
    board: BoardDetail;
    onSaved?: () => void;
  }

  let { board, onSaved }: Props = $props();
  let uploading = $state(false);
  let submitting = $state(false);

  const PRESET_COLORS: { label: string; value: string }[] = [
    { label: 'Hijau', value: '#10b981' },
    { label: 'Biru', value: '#3b82f6' },
    { label: 'Ungu', value: '#8b5cf6' },
    { label: 'Merah Muda', value: '#ec4899' },
    { label: 'Oranye', value: '#f97316' },
    { label: 'Merah', value: '#f43f5e' },
    { label: 'Teal', value: '#14b8a6' },
    { label: 'Kuning', value: '#f59e0b' },
    { label: 'Abu-abu', value: '#64748b' },
    { label: 'Indigo', value: '#6366f1' },
  ];

  const PRESET_GRADIENTS: { label: string; value: string }[] = [
    { label: 'Biru-Ungu', value: 'linear-gradient(135deg, #3b82f6, #8b5cf6)' },
    { label: 'Hijau-Teal', value: 'linear-gradient(135deg, #10b981, #14b8a6)' },
    { label: 'Oranye-Merah Muda', value: 'linear-gradient(135deg, #f97316, #ec4899)' },
    { label: 'Abu-Biru', value: 'linear-gradient(135deg, #64748b, #3b82f6)' },
  ];

  async function applyBackground(type: BoardBackgroundType | null, value: string | null) {
    submitting = true;
    try {
      await boardStore.updateBoard(board.id, {
        expected_revision: board.server_revision,
        background_type: type,
        background_value: value,
      });
      toastStore.success('Latar papan berhasil diperbarui.');
      onSaved?.();
    } catch (err) {
      if (err instanceof ApiClientError) {
        toastStore.error(err.friendlyMessage);
      } else {
        toastStore.error('Gagal memperbarui latar papan.');
      }
    } finally {
      submitting = false;
    }
  }

  function handleColorClick(color: string) {
    void applyBackground('color', color);
  }

  function handleGradientClick(gradient: string) {
    void applyBackground('gradient', gradient);
  }

  function handleRemoveBackground() {
    void applyBackground(null, null);
  }

  let fileInput: HTMLInputElement | undefined = $state();

  function handleUploadClick() {
    fileInput?.click();
  }

  async function handleFileChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    // Client-side validation
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      toastStore.error('Tipe gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.');
      input.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toastStore.error('Ukuran gambar melebihi batas maksimum 5 MB.');
      input.value = '';
      return;
    }

    uploading = true;
    try {
      const result = await uploadBoardBackgroundImage(board.id, file);
      // Now update the board with the uploaded image URL
      await applyBackground('image', result.url);
    } catch (err) {
      if (err instanceof ApiClientError) {
        toastStore.error(err.friendlyMessage);
      } else {
        toastStore.error('Gagal mengunggah gambar latar.');
      }
    } finally {
      uploading = false;
      input.value = '';
    }
  }

  const isActive = $derived(board.background_type !== null && board.background_type !== undefined);
</script>

<div class="flex flex-col gap-4">
  <h4 class="text-sm font-medium text-slate-700">Latar Papan</h4>

  <!-- Current background preview -->
  {#if isActive}
    <div class="flex items-center gap-3">
      <div
        class="h-10 w-16 rounded-md border border-slate-200 shadow-sm"
        style={board.background_type === 'color'
          ? `background-color: ${board.background_value}`
          : board.background_type === 'gradient'
            ? `background: ${board.background_value}`
            : `background-image: url(${board.background_value}); background-size: cover; background-position: center;`}
      ></div>
      <span class="text-xs text-slate-500">
        {board.background_type === 'color'
          ? 'Warna solid'
          : board.background_type === 'gradient'
            ? 'Gradien'
            : 'Gambar'}
      </span>
    </div>
  {/if}

  <!-- Preset colors -->
  <div>
    <p class="mb-2 text-xs font-medium text-slate-500">Warna</p>
    <div class="flex flex-wrap gap-2">
      {#each PRESET_COLORS as color (color.value)}
        <button
          type="button"
          disabled={submitting || uploading}
          onclick={() => handleColorClick(color.value)}
          class="h-8 w-8 rounded-md border-2 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:ring-offset-1 disabled:opacity-50 {board.background_type === 'color' && board.background_value === color.value ? 'border-slate-900 ring-2 ring-slate-900/20' : 'border-transparent'}"
          style="background-color: {color.value}"
          title={color.label}
          aria-label="Pilih warna {color.label}"
        ></button>
      {/each}
    </div>
  </div>

  <!-- Preset gradients -->
  <div>
    <p class="mb-2 text-xs font-medium text-slate-500">Gradien</p>
    <div class="flex flex-wrap gap-2">
      {#each PRESET_GRADIENTS as gradient (gradient.value)}
        <button
          type="button"
          disabled={submitting || uploading}
          onclick={() => handleGradientClick(gradient.value)}
          class="h-8 w-14 rounded-md border-2 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-brand-400 focus:ring-offset-1 disabled:opacity-50 {board.background_type === 'gradient' && board.background_value === gradient.value ? 'border-slate-900 ring-2 ring-slate-900/20' : 'border-transparent'}"
          style="background: {gradient.value}"
          title={gradient.label}
          aria-label="Pilih gradien {gradient.label}"
        ></button>
      {/each}
    </div>
  </div>

  <!-- Upload image -->
  <div>
    <p class="mb-2 text-xs font-medium text-slate-500">Gambar</p>
    <input
      bind:this={fileInput}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif"
      class="hidden"
      onchange={handleFileChange}
    />
    <Button
      variant="secondary"
      size="sm"
      onclick={handleUploadClick}
      disabled={submitting || uploading}
    >
      {uploading ? 'Mengunggah...' : 'Unggah Gambar'}
    </Button>
  </div>

  <!-- Remove background -->
  {#if isActive}
    <div class="border-t border-slate-100 pt-3">
      <Button
        variant="ghost"
        size="sm"
        onclick={handleRemoveBackground}
        disabled={submitting || uploading}
      >
        Hapus Latar
      </Button>
    </div>
  {/if}
</div>
