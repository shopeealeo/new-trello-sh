// apps/web/src/lib/utils/deep-link.ts
//
// Helper navigasi deep link yang aman. Prinsip: hanya URL relatif yang dimulai
// dengan `/`. URL absolut atau scheme eksternal ditolak.

export function sanitizeDeepLink(uri: string | null | undefined): string | null {
  if (!uri) return null;
  const value = String(uri).trim();
  if (value.length === 0 || value.length > 1024) return null;
  if (value.includes('://')) return null;
  if (value.startsWith('//')) return null;
  if (!value.startsWith('/')) return null;
  return value;
}

export function isValidDeepLink(uri: string | null | undefined): boolean {
  return sanitizeDeepLink(uri) !== null;
}
