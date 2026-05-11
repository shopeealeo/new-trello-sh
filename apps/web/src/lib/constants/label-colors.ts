// apps/web/src/lib/constants/label-colors.ts
//
// Palet warna label — saturated Trello-style dengan text auto-contrast.
// Light colors (yellow/lime) → text stone-900. Sisanya → text white.

export interface LabelColor {
  id: string;
  name: string;
  bg: string;       // Saturated background (hex)
  text: string;     // Contrast text color (hex)
  swatch: string;   // Warna swatch di picker (sama dengan bg)
}

export const LABEL_COLORS: LabelColor[] = [
  { id: 'green',   name: 'Hijau',      bg: '#10b981', text: '#ffffff', swatch: '#10b981' },
  { id: 'yellow',  name: 'Kuning',     bg: '#fbbf24', text: '#1e293b', swatch: '#fbbf24' },
  { id: 'orange',  name: 'Oranye',     bg: '#f97316', text: '#ffffff', swatch: '#f97316' },
  { id: 'red',     name: 'Merah',      bg: '#f43f5e', text: '#ffffff', swatch: '#f43f5e' },
  { id: 'purple',  name: 'Ungu',       bg: '#8b5cf6', text: '#ffffff', swatch: '#8b5cf6' },
  { id: 'blue',    name: 'Biru',       bg: '#3b82f6', text: '#ffffff', swatch: '#3b82f6' },
  { id: 'teal',    name: 'Teal',       bg: '#14b8a6', text: '#ffffff', swatch: '#14b8a6' },
  { id: 'lime',    name: 'Lime',       bg: '#a3e635', text: '#1e293b', swatch: '#a3e635' },
  { id: 'pink',    name: 'Merah Muda', bg: '#ec4899', text: '#ffffff', swatch: '#ec4899' },
  { id: 'gray',    name: 'Abu-abu',    bg: '#64748b', text: '#ffffff', swatch: '#64748b' },
];

export function getLabelColorById(colorId: string): LabelColor | undefined {
  return LABEL_COLORS.find((c) => c.id === colorId);
}

export function getLabelStyle(color: string): { backgroundColor: string; color: string } {
  // If color matches a known ID, use the saturated palette
  const known = getLabelColorById(color);
  if (known) return { backgroundColor: known.bg, color: known.text };
  // If it's a hex color, use it directly with white text as fallback
  if (color.startsWith('#')) return { backgroundColor: color, color: '#ffffff' };
  // Fallback to gray
  return { backgroundColor: '#64748b', color: '#ffffff' };
}
