// apps/web/src/lib/permissions/activity-labels.ts
//
// Label Bahasa Indonesia untuk kategori dan entity type activity log.

import type { ActivityCategory } from '../api/activity-api.js';

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  comments: 'Komentar',
  deletions: 'Penghapusan',
  edits: 'Perubahan',
  structure_changes: 'Struktur',
  movement: 'Perpindahan',
  attachments: 'Lampiran',
  permissions: 'Izin',
  invitations: 'Undangan',
  backups: 'Pencadangan',
  purges: 'Penghapusan Data',
  system: 'Sistem',
  security: 'Keamanan',
};

export const ACTIVITY_ENTITY_LABELS: Record<string, string> = {
  workspace: 'Ruang Kerja',
  board: 'Papan',
  list: 'Daftar',
  card: 'Kartu',
  comment: 'Komentar',
  attachment: 'Lampiran',
  workspace_member: 'Anggota Ruang Kerja',
  board_member: 'Anggota Papan',
  workspace_invitation: 'Undangan Ruang Kerja',
  board_invitation: 'Undangan Papan',
  board_permission: 'Izin Papan',
  user: 'Pengguna',
  session: 'Sesi',
};

export function labelForCategory(category: ActivityCategory): string {
  return ACTIVITY_CATEGORY_LABELS[category] ?? category;
}

export function labelForEntity(entityType: string): string {
  return ACTIVITY_ENTITY_LABELS[entityType] ?? entityType;
}
