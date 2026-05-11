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
      'bg-gradient-to-b from-brand-500 to-brand-600 text-white font-semibold shadow-xs ring-1 ring-brand-600/20 hover:from-brand-600 hover:to-brand-700 active:shadow-inner disabled:from-brand-400 disabled:to-brand-500 disabled:opacity-70',
    secondary:
      'bg-white text-stone-700 font-medium border border-stone-200 hover:bg-stone-50 hover:border-stone-300 active:bg-stone-100 disabled:bg-stone-50 disabled:text-stone-400',
    ghost:
      'bg-transparent text-stone-700 font-medium hover:bg-stone-100/80 disabled:text-stone-400',
    danger:
      'bg-gradient-to-b from-rose-500 to-rose-600 text-white font-semibold shadow-xs ring-1 ring-rose-600/20 hover:from-rose-600 hover:to-rose-700 active:shadow-inner disabled:opacity-70',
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
  class="inline-flex items-center justify-center rounded-lg transition-all disabled:cursor-not-allowed {variantClasses[variant]} {sizeClasses[size]} {extraClass}"
>
  {#if children}{@render children()}{/if}
</button>
