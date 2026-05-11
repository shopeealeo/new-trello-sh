import type { Config } from 'tailwindcss';

// Safelist warna list dynamic (bg/text/ring) — generate dari palette yg dipakai
// KanbanList LIST_COLOR_BG. Tailwind JIT tidak auto-generate class yg hanya
// muncul di lookup map, jadi kita daftarkan eksplisit di sini.
const LIST_COLORS_SAFELIST: string[] = [];
const LIST_HUES = ['emerald', 'amber', 'orange', 'rose', 'violet', 'blue', 'teal', 'lime', 'pink', 'stone'];
for (const hue of LIST_HUES) {
  LIST_COLORS_SAFELIST.push(`bg-${hue}-500`, `bg-${hue}-600`);
  LIST_COLORS_SAFELIST.push(`text-${hue}-600`, `text-${hue}-700`);
}

export default {
  content: ['./src/**/*.{html,js,svelte,ts}'],
  safelist: LIST_COLORS_SAFELIST,
  theme: {
    extend: {
      colors: {
        // Brand — indigo lembut ala Stripe/Linear
        brand: {
          50: '#F0EFFE',
          100: '#E5E3FD',
          200: '#CBC7FB',
          300: '#A8A0F7',
          400: '#857AF0',
          500: '#635BFF',
          600: '#5046E5',
          700: '#4038CC',
          800: '#3029A8',
          900: '#1F1A6B',
        },
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        xs: '0 1px 2px rgba(28,25,23,0.04), 0 1px 1px rgba(28,25,23,0.03)',
        sm: '0 2px 4px rgba(28,25,23,0.05), 0 1px 2px rgba(28,25,23,0.04)',
        md: '0 8px 16px rgba(28,25,23,0.06), 0 2px 4px rgba(28,25,23,0.04)',
        lg: '0 24px 48px rgba(28,25,23,0.12), 0 4px 12px rgba(28,25,23,0.06)',
        focus: '0 0 0 3px rgba(99,91,255,0.16)',
        soft: '0 1px 3px 0 rgb(0 0 0 / 0.05), 0 1px 2px -1px rgb(0 0 0 / 0.04)',
      },
      borderRadius: {
        md: '8px',
        lg: '10px',
        xl: '14px',
        '2xl': '20px',
      },
    },
  },
  plugins: [],
} satisfies Config;
