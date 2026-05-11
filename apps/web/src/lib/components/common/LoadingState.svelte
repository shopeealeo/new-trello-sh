<script lang="ts">
  interface Props {
    label?: string;
  }
  let { label = 'Memuat...' }: Props = $props();
</script>

<div role="status" aria-live="polite" class="flex flex-col items-center justify-center gap-3 py-10">
  <span class="inline-block h-8 w-8 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" aria-hidden="true"></span>
  <p class="text-sm text-stone-600">{label}</p>
</div>
