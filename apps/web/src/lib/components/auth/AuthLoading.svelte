<script lang="ts">
  import LoadingState from '../common/LoadingState.svelte';

  interface Props {
    title?: string;
    body?: string;
  }
  let {
    title = 'Menyiapkan sesi Anda',
    body = 'Mohon tunggu sebentar...',
  }: Props = $props();
</script>

<div class="flex min-h-screen items-center justify-center bg-stone-50 px-4">
  <div class="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-soft ring-1 ring-stone-200">
    <h1 class="text-xl font-semibold text-stone-900">{title}</h1>
    <p class="mt-2 text-sm text-stone-600">{body}</p>
    <div class="mt-6">
      <LoadingState label="Memuat..." />
    </div>
  </div>
</div>
