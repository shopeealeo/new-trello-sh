<script lang="ts">
  // Premium shimmer skeleton for Kanban loading state.
</script>

<div class="flex gap-3 overflow-hidden" aria-hidden="true" aria-label="Memuat papan...">
  {#each Array(3) as _, i (i)}
    <div class="flex w-[280px] shrink-0 flex-col gap-3 rounded-xl border border-stone-200/60 bg-white p-3 shadow-xs">
      <!-- List header skeleton -->
      <div class="flex items-center justify-between">
        <div class="h-4 w-28 animate-shimmer rounded-md bg-gradient-to-r from-stone-100 via-stone-200 to-stone-100 bg-[length:200%_100%]"></div>
        <div class="h-4 w-8 animate-shimmer rounded-md bg-gradient-to-r from-stone-100 via-stone-200 to-stone-100 bg-[length:200%_100%]"></div>
      </div>
      <!-- Card skeletons -->
      {#each Array(3) as _, j (j)}
        <div class="flex flex-col gap-2 rounded-[10px] border border-stone-100 p-3.5">
          <div class="h-3 w-3/4 animate-shimmer rounded bg-gradient-to-r from-stone-100 via-stone-200 to-stone-100 bg-[length:200%_100%]" style="animation-delay: {j * 150}ms"></div>
          <div class="h-3 w-1/2 animate-shimmer rounded bg-gradient-to-r from-stone-100 via-stone-200 to-stone-100 bg-[length:200%_100%]" style="animation-delay: {j * 150 + 75}ms"></div>
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  @keyframes shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
  :global(.animate-shimmer) {
    animation: shimmer 1.5s ease-in-out infinite;
  }
</style>
