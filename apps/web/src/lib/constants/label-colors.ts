// apps/web/src/lib/constants/label-colors.ts
//
// Palet warna label — soft tint background + colored text (premium style).
// Terinspirasi Linear/Notion: background 12% opacity, text warna asli.

export interface LabelColor {
  id: string;
  name: string;
  bg: string;       // Soft tint background
  text: string;     // Colored text (darker shade)
  swatch: string;   // Warna swatch di picker (saturated)
}

export const LABEL_COLORS: LabelColor[] = [
  { id: 'green',   name: 'Hijau',      bg: '#ECFDF5', text: '#065F46', swatch: '#10b981' },
  { id: 'yellow',  name: 'Kuning',     bg: '#FEFCE8', text: '#854D0E', swatch: '#fbbf24' },
  { id: 'orange',  name: 'Oranye',     bg: '#FFF7ED', text: '#9A3412', swatch: '#f97316' },
  { id: 'red',     name: 'Merah',      bg: '#FEF2F2', text: '#991B1B', swatch: '#f43f5e' },
  { id: 'purple',  name: 'Ungu',       bg: '#FAF5FF', text: '#6B21A8', swatch: '#8b5cf6' },
  { id: 'blue',    name: 'Biru',       bg: '#EFF6FF', text: '#1E40AF', swatch: '#3b82f6' },
  { id: 'teal',    name: 'Teal',       bg: '#F0FDFA', text: '#115E59', swatch: '#14b8a6' },
  { id: 'lime',    name: 'Lime',       bg: '#F7FEE7', text: '#3F6212', swatch: '#a3e635' },
  { id: 'pink',    name: 'Merah Muda', bg: '#FDF2F8', text: '#9D174D', swatch: '#ec4899' },
  { id: 'gray',    name: 'Abu-abu',    bg: '#F5F5F4', text: '#44403C', swatch: '#78716C' },
];

export function getLabelColorById(colorId: string): LabelColor | undefined {
  return LABEL_COLORS.find((c) => c.id === colorId);
}

export function getLabelStyle(color: string): { backgroundColor: string; color: string } {
  const known = getLabelColorById(color);
  if (known) return { backgroundColor: known.bg, color: known.text };
  // If it's a hex color, create a soft tint (10% opacity approximation)
  if (color.startsWith('#')) {
    return { backgroundColor: color + '1A', color: color };
  }
  return { backgroundColor: '#F5F5F4', color: '#44403C' };
}
