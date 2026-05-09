<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** Variant visual. */
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    /** Ukuran. */
    size?: 'sm' | 'md' | 'lg';
    /** Disabled state. */
    disabled?: boolean;
    /** Tipe tombol HTML. */
    type?: 'button' | 'submit' | 'reset';
    /** Label aksesibilitas bila konten tombol non-teks. */
    ariaLabel?: string;
    /** Onclick handler. */
    onclick?: (event: MouseEvent) => void;
    /** Extra Tailwind class. */
    extraClass?: string;
    children?: Snippet;
  }

  let {
    variant = 'primary',
    size = 'md',
    disabled = false,
    type = 'button',
    ariaLabel,
    onclick,
    extraClass = '',
    children,
  }: Props = $props();

  const variantClasses: Record<NonNullable<Props['variant']>, string> = {
    primary:
      'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-brand-500 disabled:bg-brand-600/50',
    secondary:
      'bg-white text-slate-900 ring-1 ring-slate-200 hover:bg-slate-50 disabled:bg-slate-100',
    ghost:
      'bg-transparent text-slate-700 hover:bg-slate-100 disabled:text-slate-400',
    danger:
      'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500 disabled:bg-rose-600/50',
  };

  const sizeClasses: Record<NonNullable<Props['size']>, string> = {
    sm: 'h-8 px-3 text-sm gap-1.5',
    md: 'h-10 px-4 text-sm gap-2',
    lg: 'h-12 px-5 text-base gap-2.5',
  };
</script>

<button
  {type}
  {disabled}
  aria-label={ariaLabel}
  onclick={onclick}
  class="inline-flex items-center justify-center rounded-lg font-medium shadow-soft transition-colors disabled:cursor-not-allowed {variantClasses[variant]} {sizeClasses[size]} {extraClass}"
>
  {#if children}{@render children()}{/if}
</button>
