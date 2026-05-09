<script lang="ts">
  interface Props {
    message?: string;
  }
  let {
    message = 'Anda tidak memiliki izin untuk mengelola bagian ini.',
  }: Props = $props();
</script>

<div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
  <p>{message}</p>
</div>
