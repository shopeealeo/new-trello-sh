<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    canCreate: boolean;
    onCreate?: () => void;
  }
  let { canCreate, onCreate }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/60 px-6 py-10 text-center">
  <h3 class="text-base font-semibold text-slate-800">Belum ada daftar di papan ini.</h3>
  <p class="mt-2 max-w-md text-sm text-slate-600">
    Tambahkan daftar pertama untuk mulai menyusun kartu Anda.
  </p>
  {#if canCreate && onCreate}
    <div class="mt-4">
      <Button variant="primary" onclick={onCreate}>Tambah Daftar</Button>
    </div>
  {/if}
</div>
