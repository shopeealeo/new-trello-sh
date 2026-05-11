<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    canCreate: boolean;
    onCreate?: () => void;
  }
  let { canCreate, onCreate }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 bg-white/80 px-8 py-16 text-center">
  <!-- Minimal illustration -->
  <div class="mb-5 flex items-center gap-2 opacity-40">
    <div class="h-20 w-14 rounded-lg border-2 border-stone-300 bg-stone-50"></div>
    <div class="h-20 w-14 rounded-lg border-2 border-stone-300 bg-stone-50"></div>
    <div class="h-20 w-14 rounded-lg border-2 border-dashed border-stone-300"></div>
  </div>
  <h3 class="text-lg font-semibold tracking-tight text-stone-800">Papan masih kosong</h3>
  <p class="mt-2 max-w-sm text-sm leading-relaxed text-stone-500">
    Buat daftar pertama untuk mulai mengatur kartu dan alur kerja Anda.
  </p>
  {#if canCreate && onCreate}
    <div class="mt-5">
      <Button variant="primary" onclick={onCreate}>Buat Daftar Pertama</Button>
    </div>
  {/if}
</div>
