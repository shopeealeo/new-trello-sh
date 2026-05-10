import type { Config } from 'tailwindcss';

// Safelist warna list dynamic (bg/text/ring) — generate dari palette yg dipakai
// KanbanList LIST_COLOR_BG. Tailwind JIT tidak auto-generate class yg hanya
// muncul di lookup map, jadi kita daftarkan eksplisit di sini.
const LIST_COLORS_SAFELIST: string[] = [];
const LIST_HUES = ['emerald', 'amber', 'orange', 'rose', 'violet', 'blue', 'teal', 'lime', 'pink', 'slate'];
for (const hue of LIST_HUES) {
  // Background shades untuk list
  LIST_COLORS_SAFELIST.push(`bg-${hue}-600`, `bg-${hue}-700`);
  // Text shades (name + muted)
  LIST_COLORS_SAFELIST.push(`text-${hue}-50`, `text-${hue}-100`, `text-${hue}-200`, `text-${hue}-300`);
}

export default {
  content: ['./src/**/*.{html,js,svelte,ts}'],
  safelist: LIST_COLORS_SAFELIST,
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
      },
      fontFamily: {
        sans: [
          '"Inter"',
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
        soft: '0 1px 3px 0 rgb(0 0 0 / 0.05), 0 1px 2px -1px rgb(0 0 0 / 0.04)',
      },
    },
  },
  plugins: [],
} satisfies Config;
