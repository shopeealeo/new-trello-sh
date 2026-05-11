<script lang="ts">
  interface TabItem {
    id: string;
    label: string;
    disabled?: boolean;
  }

  interface Props {
    tabs: TabItem[];
    active: string;
    onChange: (id: string) => void;
    ariaLabel?: string;
  }

  let { tabs, active, onChange, ariaLabel = 'Tab' }: Props = $props();
</script>

<div role="tablist" aria-label={ariaLabel}>
  <div class="flex flex-wrap gap-1">
    {#each tabs as tab (tab.id)}
      <button
        type="button"
        role="tab"
        aria-selected={tab.id === active}
        aria-disabled={tab.disabled}
        disabled={tab.disabled}
        onclick={() => !tab.disabled && onChange(tab.id)}
        class="rounded-lg px-3 py-1.5 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:text-stone-400 {tab.id === active
          ? 'bg-brand-50 text-brand-700 shadow-xs'
          : 'text-stone-600 hover:bg-stone-100/60 hover:text-stone-800'}"
      >
        {tab.label}
      </button>
    {/each}
  </div>
</div>
