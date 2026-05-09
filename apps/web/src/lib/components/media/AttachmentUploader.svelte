<script lang="ts">
  import CameraCaptureButton from './CameraCaptureButton.svelte';
  import FilePickerButton from './FilePickerButton.svelte';
  import { mediaStore } from '$lib/stores/media-store.js';
  import { toastStore } from '$lib/stores/toast-store.js';
  import { formatBytes } from '$lib/utils/format-bytes.js';

  interface Props {
    cardId: string;
    disabled?: boolean;
    allowedMimeTypes?: string[];
    maxSizeBytes?: number;
  }

  const DEFAULT_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const DEFAULT_MAX = 10 * 1024 * 1024;

  let {
    cardId,
    disabled = false,
    allowedMimeTypes = DEFAULT_MIME,
    maxSizeBytes = DEFAULT_MAX,
  }: Props = $props();

  function validateFile(file: File): string | null {
    if (file.size <= 0) return 'Berkas tidak valid.';
    if (file.size > maxSizeBytes) return 'Ukuran berkas terlalu besar.';
    if (file.type && !allowedMimeTypes.includes(file.type)) {
      return 'Format berkas belum didukung.';
    }
    return null;
  }

  async function handleFile(file: File, source: 'file' | 'camera') {
    const error = validateFile(file);
    if (error) {
      toastStore.error(error);
      return;
    }
    const result = await mediaStore.upload(cardId, {
      file,
      filename: file.name || 'berkas',
      source,
    });
    if (result) {
      toastStore.success('Lampiran berhasil diunggah.');
    } else {
      toastStore.error('Gagal mengunggah lampiran.');
    }
  }

  function handleFiles(files: File[]) {
    for (const file of files) {
      void handleFile(file, 'file');
    }
  }

  function handleCapture(file: File) {
    void handleFile(file, 'camera');
  }
</script>

<div class="flex flex-wrap items-center gap-2">
  <CameraCaptureButton {disabled} onCapture={handleCapture} />
  <FilePickerButton
    {disabled}
    accept={allowedMimeTypes.join(',')}
    onFiles={handleFiles}
  />
  <p class="text-xs text-slate-500">
    Maksimum {formatBytes(maxSizeBytes)} per berkas.
  </p>
</div>
