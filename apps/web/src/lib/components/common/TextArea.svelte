<script lang="ts">
  interface Props {
    id?: string;
    value: string;
    placeholder?: string;
    rows?: number;
    disabled?: boolean;
    maxlength?: number;
    invalid?: boolean;
    ariaLabel?: string;
    onInput?: (value: string) => void;
  }

  let {
    id,
    value = $bindable(''),
    placeholder,
    rows = 3,
    disabled = false,
    maxlength,
    invalid = false,
    ariaLabel,
    onInput,
  }: Props = $props();

  function handleInput(event: Event) {
    const v = (event.target as HTMLTextAreaElement).value;
    value = v;
    onInput?.(v);
  }
</script>

<textarea
  {id}
  {disabled}
  {placeholder}
  {rows}
  {maxlength}
  aria-label={ariaLabel}
  aria-invalid={invalid}
  value={value}
  oninput={handleInput}
  class="block w-full rounded-lg border px-3 py-2 text-sm text-slate-900 shadow-sm transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 {invalid
    ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
    : 'border-slate-200 focus:border-brand-500 focus:ring-brand-100'}"
></textarea>
