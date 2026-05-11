<script lang="ts">
  interface Props {
    checked: boolean;
    onChange: (value: boolean) => void;
    label?: string;
    disabled?: boolean;
    ariaLabel?: string;
  }
  let {
    checked,
    onChange,
    label,
    disabled = false,
    ariaLabel,
  }: Props = $props();
</script>

<label class="inline-flex items-center gap-2 text-sm text-stone-700">
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel ?? label ?? 'Alihkan'}
    {disabled}
    onclick={() => !disabled && onChange(!checked)}
    class="relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:cursor-not-allowed {checked
      ? 'bg-brand-600'
      : 'bg-stone-300'}"
  >
    <span
      class="pointer-events-none inline-block h-4 w-4 transtone-x-0 transform rounded-full bg-white shadow-sm ring-0 transition-transform {checked
        ? 'transtone-x-4'
        : ''}"
      aria-hidden="true"
    ></span>
  </button>
  {#if label}<span>{label}</span>{/if}
</label>
