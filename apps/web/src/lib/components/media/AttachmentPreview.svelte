<script lang="ts">
  import { onMount } from 'svelte';
  import {
    getAttachmentFileUrl,
    type AttachmentItem,
  } from '$lib/api/media-api.js';
  import { getFreshIdToken } from '$lib/firebase/auth.js';

  interface Props {
    attachment: AttachmentItem;
    size?: 'sm' | 'md' | 'lg';
    alt?: string;
  }
  let { attachment, size = 'md', alt }: Props = $props();

  let objectUrl = $state<string | null>(null);
  let loadError = $state(false);

  const finalUrl = $derived(
    attachment.canonical_url ?? attachment.thumbnail_url ?? null,
  );

  async function fetchProxy(): Promise<void> {
    try {
      const token = await getFreshIdToken();
      if (!token) {
        loadError = true;
        return;
      }
      const res = await fetch(getAttachmentFileUrl(attachment.id), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        loadError = true;
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = url;
    } catch {
      loadError = true;
    }
  }

  onMount(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  });

  $effect(() => {
    loadError = false;
    if (finalUrl) {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      return;
    }
    void fetchProxy();
  });

  const sizeClass = $derived(
    size === 'sm'
      ? 'h-20 w-20'
      : size === 'lg'
        ? 'h-64 w-full'
        : 'h-32 w-full',
  );

  const displaySrc = $derived(finalUrl ?? objectUrl);
</script>

<div
  class="flex {sizeClass} items-center justify-center overflow-hidden rounded-lg bg-stone-100 text-stone-400"
>
  {#if displaySrc}
    <img
      src={displaySrc}
      alt={alt ?? attachment.filename}
      class="h-full w-full object-cover"
      loading="lazy"
    />
  {:else if loadError}
    <span class="px-2 text-center text-xs text-stone-500">
      Pratinjau tidak tersedia.
    </span>
  {:else}
    <span class="text-xs text-stone-500">Memuat pratinjau...</span>
  {/if}
</div>
