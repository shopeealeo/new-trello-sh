<script lang="ts">
  interface Props {
    loading?: boolean;
    onclick: () => void;
    label?: string;
  }
  let { loading = false, onclick, label = 'Masuk dengan Google' }: Props = $props();
</script>

<button
  type="button"
  onclick={onclick}
  disabled={loading}
  class="inline-flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-5 text-sm font-medium text-stone-800 shadow-soft ring-1 ring-stone-200 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:bg-stone-100"
  aria-label={label}
>
  {#if loading}
    <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" aria-hidden="true"></span>
    <span>Sedang memproses...</span>
  {:else}
    <!-- Logo Google sederhana (warna resmi). Tidak ada dependensi eksternal. -->
    <svg aria-hidden="true" viewBox="0 0 24 24" class="h-5 w-5">
      <path fill="#4285F4" d="M21.35 11.1h-9.17v2.92h5.22c-.23 1.4-.93 2.58-1.99 3.37v2.8h3.21c1.88-1.73 2.96-4.28 2.96-7.28 0-.59-.05-1.15-.13-1.81z"/>
      <path fill="#34A853" d="M12.18 21c2.67 0 4.91-.88 6.55-2.4l-3.21-2.49c-.89.6-2.03.96-3.34.96-2.57 0-4.75-1.74-5.53-4.07H3.34v2.56A9 9 0 0 0 12.18 21z"/>
      <path fill="#FBBC05" d="M6.65 12.99A5.42 5.42 0 0 1 6.35 11c0-.69.12-1.36.3-1.99V6.45H3.34A9 9 0 0 0 3 11c0 1.48.35 2.87.97 4.1l2.68-2.11z"/>
      <path fill="#EA4335" d="M12.18 5.84c1.45 0 2.75.5 3.77 1.48l2.83-2.82C17.09 2.92 14.85 2 12.18 2A9 9 0 0 0 3.34 6.45L6.65 9.01c.77-2.33 2.96-4.07 5.53-4.07z"/>
    </svg>
    <span>{label}</span>
  {/if}
</button>
