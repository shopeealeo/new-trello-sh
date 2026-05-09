<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';

  interface Props {
    value: string;
    loading: boolean;
    onInput: (value: string) => void;
    onClose: () => void;
  }
  let { value, loading, onInput, onClose }: Props = $props();

  let inputRef = $state<HTMLInputElement | null>(null);

  onMount(() => {
    if (browser) {
      setTimeout(() => inputRef?.focus(), 0);
    }
  });
</script>

<div class="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
  <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="9" r="6" />
    <path d="M17 17l-3.5-3.5" />
  </svg>
  <input
    bind:this={inputRef}
    type="text"
    value={value}
    oninput={(e) => onInput((e.target as HTMLInputElement).value)}
    placeholder="Cari ruang kerja, papan, kartu, atau anggota..."
    aria-label="Kolom pencarian Pusat Perintah"
    class="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
    maxlength={120}
  />
  {#if loading}
    <span class="inline-block h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" aria-hidden="true"></span>
  {/if}
  <button
    type="button"
    class="rounded-md px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100"
    onclick={onClose}
    aria-label="Tutup"
  >
    Esc
  </button>
</div>
