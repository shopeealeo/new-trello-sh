<script lang="ts">
  // Placeholder skeleton Kanban saat data awal dimuat.
</script>

<div class="flex gap-3 overflow-hidden" aria-hidden="true">
  {#each Array(3) as _, i (i)}
    <div class="flex h-64 w-72 shrink-0 animate-pulse flex-col gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <div class="h-4 w-32 rounded bg-slate-200"></div>
      <div class="h-16 w-full rounded bg-slate-100"></div>
      <div class="h-16 w-full rounded bg-slate-100"></div>
      <div class="h-16 w-full rounded bg-slate-100"></div>
    </div>
  {/each}
</div>
