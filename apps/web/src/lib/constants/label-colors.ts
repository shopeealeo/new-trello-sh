// apps/web/src/lib/constants/label-colors.ts
//
// Palet warna label — terinspirasi Trello, disesuaikan agar lembut dan premium.
// 10 warna × 2 shade (light untuk background, dark untuk teks).

export interface LabelColor {
  id: string;
  name: string;
  bg: string;       // Background color (hex)
  text: string;     // Text color (hex) for contrast
}

export const LABEL_COLORS: LabelColor[] = [
  { id: 'green',   name: 'Hijau',    bg: '#dcfce7', text: '#166534' },
  { id: 'yellow',  name: 'Kuning',   bg: '#fef9c3', text: '#854d0e' },
  { id: 'orange',  name: 'Oranye',   bg: '#ffedd5', text: '#9a3412' },
  { id: 'red',     name: 'Merah',    bg: '#fee2e2', text: '#991b1b' },
  { id: 'purple',  name: 'Ungu',     bg: '#f3e8ff', text: '#6b21a8' },
  { id: 'blue',    name: 'Biru',     bg: '#dbeafe', text: '#1e40af' },
  { id: 'teal',    name: 'Teal',     bg: '#ccfbf1', text: '#115e59' },
  { id: 'lime',    name: 'Lime',     bg: '#ecfccb', text: '#3f6212' },
  { id: 'pink',    name: 'Merah Muda', bg: '#fce7f3', text: '#9d174d' },
  { id: 'gray',    name: 'Abu-abu',  bg: '#f1f5f9', text: '#475569' },
];

export function getLabelColorById(colorId: string): LabelColor | undefined {
  return LABEL_COLORS.find((c) => c.id === colorId);
}

export function getLabelStyle(color: string): { backgroundColor: string; color: string } {
  // If color matches a known ID, use the palette
  const known = getLabelColorById(color);
  if (known) return { backgroundColor: known.bg, color: known.text };
  // If it's a hex color, use it directly with dark text
  if (color.startsWith('#')) return { backgroundColor: color, color: '#1e293b' };
  // Fallback
  return { backgroundColor: '#f1f5f9', color: '#475569' };
}
