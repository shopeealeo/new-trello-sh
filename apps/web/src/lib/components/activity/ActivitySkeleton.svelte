<script lang="ts">
  // Placeholder saat riwayat aktivitas dimuat pertama kali.
</script>

<div class="flex flex-col gap-2" aria-hidden="true">
  {#each Array(5) as _, i (i)}
    <div class="flex items-start gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <div class="h-8 w-8 animate-pulse rounded-full bg-slate-200"></div>
      <div class="flex-1 space-y-2">
        <div class="h-3 w-3/4 animate-pulse rounded bg-slate-200"></div>
        <div class="h-3 w-1/3 animate-pulse rounded bg-slate-100"></div>
      </div>
    </div>
  {/each}
</div>
