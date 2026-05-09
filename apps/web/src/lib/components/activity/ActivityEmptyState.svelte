<script lang="ts">
  interface Props {
    message?: string;
  }
  let { message = 'Tidak ada aktivitas yang cocok.' }: Props = $props();
</script>

<div class="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-sm text-slate-600">
  <svg aria-hidden="true" viewBox="0 0 24 24" class="h-8 w-8 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 6h16M4 12h16M4 18h10" />
  </svg>
  <p>{message}</p>
</div>
