<script lang="ts">
  interface Props {
    title?: string;
    message: string;
    onRetry?: () => void;
    retryLabel?: string;
  }
  let {
    title = 'Terjadi kesalahan',
    message,
    onRetry,
    retryLabel = 'Coba Lagi',
  }: Props = $props();
</script>

<div role="alert" class="rounded-xl border border-rose-200 bg-rose-50 p-5">
  <h3 class="text-sm font-semibold text-rose-800">{title}</h3>
  <p class="mt-1 text-sm text-rose-700">{message}</p>
  {#if onRetry}
    <button
      type="button"
      onclick={onRetry}
      class="mt-3 inline-flex h-9 items-center rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-700"
    >
      {retryLabel}
    </button>
  {/if}
</div>
