<script lang="ts">
  interface Option {
    value: string;
    label: string;
    disabled?: boolean;
  }

  interface Props {
    id?: string;
    value: string;
    options: Option[];
    disabled?: boolean;
    onChange?: (value: string) => void;
    ariaLabel?: string;
  }

  let {
    id,
    value = $bindable(''),
    options,
    disabled = false,
    onChange,
    ariaLabel,
  }: Props = $props();

  function handleChange(event: Event) {
    const v = (event.target as HTMLSelectElement).value;
    value = v;
    onChange?.(v);
  }
</script>

<select
  {id}
  {disabled}
  aria-label={ariaLabel}
  value={value}
  onchange={handleChange}
  class="block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:cursor-not-allowed disabled:bg-stone-100"
>
  {#each options as opt (opt.value)}
    <option value={opt.value} disabled={opt.disabled}>{opt.label}</option>
  {/each}
</select>
