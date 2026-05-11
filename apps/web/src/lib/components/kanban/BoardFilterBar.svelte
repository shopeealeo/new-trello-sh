<script lang="ts">
  import { boardFilterStore } from '$lib/stores/board-filter-store.js';
  import { getLabelStyle } from '$lib/constants/label-colors.js';

  interface LabelOption {
    id: string;
    name: string;
    color: string;
  }

  interface AssigneeOption {
    id: string;
    name: string;
    photo?: string | null;
  }

  interface Props {
    labels?: LabelOption[];
    assignees?: AssigneeOption[];
    onClose: () => void;
  }

  let { labels = [], assignees = [], onClose }: Props = $props();

  let filter = $state({ text: '', labelIds: new Set<string>(), assigneeIds: new Set<string>() });

  const unsub = boardFilterStore.subscribe((f) => {
    filter = { text: f.text, labelIds: new Set(f.labelIds), assigneeIds: new Set(f.assigneeIds) };
  });

  import { onDestroy } from 'svelte';
  onDestroy(() => unsub());

  function handleTextInput(e: Event) {
    boardFilterStore.setTextFilter((e.target as HTMLInputElement).value);
  }

  function getInitials(name: string): string {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0]!.charAt(0).toUpperCase();
    return (parts[0]!.charAt(0) + parts[parts.length - 1]!.charAt(0)).toUpperCase();
  }

  function avatarBg(seed: string): string {
    const palette = ['#3b82f6','#10b981','#f97316','#8b5cf6','#ec4899','#14b8a6','#f43f5e','#64748b'];
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) & 0xffffffff;
    return palette[Math.abs(hash) % palette.length]!;
  }
</script>

<div
  class="absolute right-0 top-full z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-black/5"
  role="dialog"
  aria-label="Filter kartu"
>
  <!-- Header -->
  <div class="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
    <span class="text-sm font-semibold text-slate-800">Filter Kartu</span>
    <button
      type="button"
      onclick={onClose}
      class="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      aria-label="Tutup filter"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M5 5l10 10M15 5l-10 10" />
      </svg>
    </button>
  </div>

  <div class="flex flex-col gap-4 p-3">
    <!-- Text search -->
    <div class="flex flex-col gap-1.5">
      <label for="filter-text" class="text-xs font-medium text-slate-600">Judul kartu</label>
      <div class="relative">
        <svg aria-hidden="true" viewBox="0 0 20 20" class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="9" cy="9" r="6" />
          <path d="M17 17l-3.5-3.5" />
        </svg>
        <input
          id="filter-text"
          type="text"
          value={filter.text}
          oninput={handleTextInput}
          placeholder="Cari judul kartu..."
          class="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-800 placeholder-slate-400 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      </div>
    </div>

    <!-- Label filter -->
    {#if labels.length > 0}
      <div class="flex flex-col gap-1.5">
        <span class="text-xs font-medium text-slate-600">Label</span>
        <div class="flex flex-wrap gap-1.5">
          {#each labels as label (label.id)}
            {@const style = getLabelStyle(label.color)}
            {@const active = filter.labelIds.has(label.id)}
            <button
              type="button"
              onclick={() => boardFilterStore.toggleLabel(label.id)}
              class="inline-flex h-6 items-center rounded-md px-2 text-[11px] font-semibold transition-all {active ? 'ring-2 ring-offset-1 ring-brand-500 opacity-100' : 'opacity-70 hover:opacity-100'}"
              style="background-color: {style.backgroundColor}; color: {style.color};"
              aria-pressed={active}
              title={label.name}
            >
              <span class="max-w-[80px] truncate">{label.name}</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Assignee filter -->
    {#if assignees.length > 0}
      <div class="flex flex-col gap-1.5">
        <span class="text-xs font-medium text-slate-600">Dibuat oleh</span>
        <div class="flex flex-wrap gap-1.5">
          {#each assignees as person (person.id)}
            {@const active = filter.assigneeIds.has(person.id)}
            <button
              type="button"
              onclick={() => boardFilterStore.toggleAssignee(person.id)}
              class="inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs transition-all {active ? 'border-brand-400 bg-brand-50 text-brand-700 ring-1 ring-brand-300' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}"
              aria-pressed={active}
              title={person.name}
            >
              {#if person.photo}
                <img src={person.photo} alt="" class="h-5 w-5 rounded-full object-cover" referrerpolicy="no-referrer" />
              {:else}
                <span
                  class="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style="background-color: {avatarBg(person.id)};"
                  aria-hidden="true"
                >{getInitials(person.name)}</span>
              {/if}
              <span class="max-w-[80px] truncate">{person.name}</span>
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  <!-- Footer: clear -->
  <div class="border-t border-slate-100 px-3 py-2">
    <button
      type="button"
      onclick={() => boardFilterStore.clearAll()}
      class="w-full rounded-lg py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
    >
      Hapus semua filter
    </button>
  </div>
</div>
