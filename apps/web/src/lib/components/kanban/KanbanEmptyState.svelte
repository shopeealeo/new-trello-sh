<script lang="ts">
  import Button from '../common/Button.svelte';

  interface Props {
    canCreate: boolean;
    onCreate?: () => void;
  }
  let { canCreate, onCreate }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-white/60 px-6 py-10 text-center">
  <h3 class="text-base font-semibold text-stone-800">Belum ada daftar di papan ini.</h3>
  <p class="mt-2 max-w-md text-sm text-stone-600">
    Tambahkan daftar pertama untuk mulai menyusun kartu Anda.
  </p>
  {#if canCreate && onCreate}
    <div class="mt-4">
      <Button variant="primary" onclick={onCreate}>Tambah Daftar</Button>
    </div>
  {/if}
</div>
