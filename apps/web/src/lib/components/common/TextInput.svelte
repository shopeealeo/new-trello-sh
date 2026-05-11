<script lang="ts">
  interface Props {
    id?: string;
    value: string;
    placeholder?: string;
    type?: 'text' | 'email' | 'number' | 'url';
    disabled?: boolean;
    readonly?: boolean;
    autocomplete?: string;
    maxlength?: number;
    minlength?: number;
    onInput?: (value: string) => void;
    onChange?: (value: string) => void;
    invalid?: boolean;
    ariaLabel?: string;
  }

  let {
    id,
    value = $bindable(''),
    placeholder,
    type = 'text',
    disabled = false,
    readonly = false,
    autocomplete,
    maxlength,
    minlength,
    onInput,
    onChange,
    invalid = false,
    ariaLabel,
  }: Props = $props();

  function handleInput(event: Event) {
    const v = (event.target as HTMLInputElement).value;
    value = v;
    onInput?.(v);
  }

  function handleChange(event: Event) {
    const v = (event.target as HTMLInputElement).value;
    value = v;
    onChange?.(v);
  }
</script>

<input
  {id}
  {type}
  {disabled}
  {readonly}
  {placeholder}
  autocomplete={autocomplete as AutoFill | undefined}
  {maxlength}
  {minlength}
  aria-label={ariaLabel}
  aria-invalid={invalid}
  value={value}
  oninput={handleInput}
  onchange={handleChange}
  class="block w-full rounded-lg border px-3 py-2 text-sm text-stone-900 shadow-sm transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-stone-100 {invalid
    ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200'
    : 'border-stone-200 focus:border-brand-500 focus:ring-brand-100'}"
/>
