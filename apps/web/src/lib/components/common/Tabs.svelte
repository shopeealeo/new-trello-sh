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

<div role="tablist" aria-label={ariaLabel} class="border-b border-stone-200">
  <div class="flex flex-wrap gap-1">
    {#each tabs as tab (tab.id)}
      <button
        type="button"
        role="tab"
        aria-selected={tab.id === active}
        aria-disabled={tab.disabled}
        disabled={tab.disabled}
        onclick={() => !tab.disabled && onChange(tab.id)}
        class="rounded-t-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:text-stone-400 {tab.id === active
          ? 'border-b-2 border-brand-600 text-brand-700'
          : 'border-b-2 border-transparent text-stone-600 hover:text-stone-900'}"
      >
        {tab.label}
      </button>
    {/each}
  </div>
</div>
