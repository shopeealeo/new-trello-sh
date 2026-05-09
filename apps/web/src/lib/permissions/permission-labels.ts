// apps/web/src/lib/permissions/permission-labels.ts
//
// Pemetaan permission key → label Bahasa Indonesia dan pengelompokan untuk
// editor izin papan. Frontend **hanya** memakai peta ini untuk UX; keputusan
// izin tetap di Worker.

export interface PermissionGroup {
  id: string;
  title: string;
  description?: string;
  permissions: { key: string; label: string; hint?: string }[];
}

export const PERMISSION_LABELS: Record<string, string> = {
  // Workspace
  'workspace.view': 'Melihat ruang kerja',
  'workspace.update': 'Mengubah ruang kerja',
  'workspace.delete': 'Menghapus ruang kerja',
  'workspace.invite_member': 'Mengundang anggota ruang kerja',
  'workspace.remove_member': 'Menghapus anggota ruang kerja',
  'workspace.manage_roles': 'Mengatur peran anggota ruang kerja',
  'workspace.create_board': 'Membuat papan',
  'workspace.view_all_boards': 'Melihat seluruh papan',
  'workspace.view_audit_log': 'Melihat catatan audit',
  'workspace.export': 'Mengekspor ruang kerja',

  // Board
  'board.view': 'Melihat papan',
  'board.update': 'Mengubah papan',
  'board.archive': 'Mengarsipkan papan',
  'board.restore': 'Memulihkan papan',
  'board.delete': 'Menghapus papan',
  'board.invite_member': 'Mengundang anggota papan',
  'board.manage_roles': 'Mengatur peran papan',
  'board.view_activity': 'Melihat riwayat aktivitas papan',
  'board.export': 'Mengekspor papan',

  // List
  'list.create': 'Membuat daftar',
  'list.update': 'Mengubah daftar',
  'list.move': 'Memindahkan daftar',
  'list.archive': 'Mengarsipkan daftar',
  'list.restore': 'Memulihkan daftar',
  'list.delete': 'Menghapus daftar',

  // Card
  'card.view': 'Melihat kartu',
  'card.create': 'Membuat kartu',
  'card.update': 'Mengubah kartu',
  'card.move': 'Memindahkan kartu',
  'card.archive': 'Mengarsipkan kartu',
  'card.restore': 'Memulihkan kartu',
  'card.delete': 'Menghapus kartu',
  'card.assign_member': 'Menugaskan anggota ke kartu',
  'card.manage_labels': 'Mengatur label kartu',
  'card.set_due_date': 'Mengatur tenggat',
  'card.comment': 'Memberi komentar',
  'card.upload_attachment': 'Mengunggah lampiran',
  'card.view_activity': 'Melihat riwayat aktivitas kartu',

  // Comment
  'comment.create': 'Membuat komentar',
  'comment.update_own': 'Mengubah komentar sendiri',
  'comment.delete_own': 'Menghapus komentar sendiri',
  'comment.moderate': 'Moderasi komentar',

  // Attachment
  'attachment.upload': 'Mengunggah lampiran',
  'attachment.delete_own': 'Menghapus lampiran sendiri',
  'attachment.moderate': 'Moderasi lampiran',

  // Media (Tahap 4.1)
  'media.capture.create': 'Mengambil media',
  'media.capture.finalize': 'Menyelesaikan unggahan media',
  'media.attachment.view': 'Melihat lampiran media',
  'media.attachment.delete': 'Menghapus lampiran media',
  'media.attachment.route_telegram': 'Mengirim media ke Telegram',
  'media.attachment.route_chat': 'Mengirim media ke obrolan',
  'media.attachment.retry_upload': 'Mengulang unggahan media',
  'media.attachment.manage_provider': 'Mengatur provider media',

  // Chat (Tahap 4.1)
  'chat.room.view': 'Melihat ruang obrolan',
  'chat.room.send_message': 'Mengirim pesan obrolan',
  'chat.room.reply': 'Membalas pesan obrolan',
  'chat.room.delete_own_message': 'Menghapus pesan sendiri',
  'chat.room.delete_any_message': 'Menghapus pesan orang lain',
  'chat.room.manage_members': 'Mengelola anggota obrolan',
  'chat.room.manage_settings': 'Mengatur obrolan',
  'chat.room.view_history': 'Melihat riwayat obrolan',
  'chat.room.attach_file': 'Melampirkan berkas ke obrolan',

  // Label routing
  'label.route.create': 'Membuat rute label',
  'label.route.update': 'Mengubah rute label',
  'label.route.delete': 'Menghapus rute label',
  'label.route.enable': 'Mengaktifkan rute label',
  'label.route.disable': 'Menonaktifkan rute label',

  // Telegram target
  'telegram.target.create': 'Membuat target Telegram',
  'telegram.target.update': 'Mengubah target Telegram',
  'telegram.target.delete': 'Menghapus target Telegram',
  'telegram.target.enable': 'Mengaktifkan target Telegram',
  'telegram.target.disable': 'Menonaktifkan target Telegram',

  // List preference
  'list.preference.update_own': 'Mengubah preferensi daftar sendiri',
  'list.move_to_board': 'Memindahkan daftar antar papan',
};

export function labelForPermissionKey(key: string): string {
  return PERMISSION_LABELS[key] ?? key;
}

/**
 * Kelompok izin yang ditampilkan di editor izin papan. Hanya izin berskop
 * papan yang disertakan — izin workspace/system dikelola di halaman lain.
 */
export const BOARD_PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'board',
    title: 'Papan',
    permissions: [
      { key: 'board.view', label: 'Melihat papan' },
      { key: 'board.update', label: 'Mengubah papan' },
      { key: 'board.archive', label: 'Mengarsipkan papan' },
      { key: 'board.restore', label: 'Memulihkan papan' },
      { key: 'board.delete', label: 'Menghapus papan' },
      { key: 'board.invite_member', label: 'Mengundang anggota papan' },
      { key: 'board.manage_roles', label: 'Mengatur peran papan' },
      { key: 'board.view_activity', label: 'Melihat riwayat aktivitas papan' },
      { key: 'board.export', label: 'Mengekspor papan' },
    ],
  },
  {
    id: 'list',
    title: 'Daftar',
    permissions: [
      { key: 'list.create', label: 'Membuat daftar' },
      { key: 'list.update', label: 'Mengubah daftar' },
      { key: 'list.move', label: 'Memindahkan daftar' },
      { key: 'list.archive', label: 'Mengarsipkan daftar' },
      { key: 'list.restore', label: 'Memulihkan daftar' },
      { key: 'list.delete', label: 'Menghapus daftar' },
    ],
  },
  {
    id: 'card',
    title: 'Kartu',
    permissions: [
      { key: 'card.view', label: 'Melihat kartu' },
      { key: 'card.create', label: 'Membuat kartu' },
      { key: 'card.update', label: 'Mengubah kartu' },
      { key: 'card.move', label: 'Memindahkan kartu' },
      { key: 'card.archive', label: 'Mengarsipkan kartu' },
      { key: 'card.restore', label: 'Memulihkan kartu' },
      { key: 'card.delete', label: 'Menghapus kartu' },
      { key: 'card.assign_member', label: 'Menugaskan anggota ke kartu' },
      { key: 'card.manage_labels', label: 'Mengatur label kartu' },
      { key: 'card.set_due_date', label: 'Mengatur tenggat' },
      { key: 'card.comment', label: 'Memberi komentar' },
      { key: 'card.upload_attachment', label: 'Mengunggah lampiran' },
      { key: 'card.view_activity', label: 'Melihat riwayat aktivitas kartu' },
    ],
  },
  {
    id: 'comment',
    title: 'Komentar',
    permissions: [
      { key: 'comment.create', label: 'Membuat komentar' },
      { key: 'comment.update_own', label: 'Mengubah komentar sendiri' },
      { key: 'comment.delete_own', label: 'Menghapus komentar sendiri' },
      { key: 'comment.moderate', label: 'Moderasi komentar' },
    ],
  },
  {
    id: 'attachment',
    title: 'Lampiran',
    permissions: [
      { key: 'attachment.upload', label: 'Mengunggah lampiran' },
      { key: 'attachment.delete_own', label: 'Menghapus lampiran sendiri' },
      { key: 'attachment.moderate', label: 'Moderasi lampiran' },
    ],
  },
  {
    id: 'media',
    title: 'Media',
    permissions: [
      { key: 'media.capture.create', label: 'Mengambil media' },
      { key: 'media.capture.finalize', label: 'Menyelesaikan unggahan media' },
      { key: 'media.attachment.view', label: 'Melihat lampiran media' },
      { key: 'media.attachment.delete', label: 'Menghapus lampiran media' },
      { key: 'media.attachment.route_telegram', label: 'Mengirim media ke Telegram' },
      { key: 'media.attachment.route_chat', label: 'Mengirim media ke obrolan' },
      { key: 'media.attachment.retry_upload', label: 'Mengulang unggahan media' },
      { key: 'media.attachment.manage_provider', label: 'Mengatur provider media' },
    ],
  },
  {
    id: 'chat',
    title: 'Obrolan',
    permissions: [
      { key: 'chat.room.view', label: 'Melihat ruang obrolan' },
      { key: 'chat.room.send_message', label: 'Mengirim pesan obrolan' },
      { key: 'chat.room.reply', label: 'Membalas pesan obrolan' },
      { key: 'chat.room.delete_own_message', label: 'Menghapus pesan sendiri' },
      { key: 'chat.room.delete_any_message', label: 'Menghapus pesan orang lain' },
      { key: 'chat.room.manage_members', label: 'Mengelola anggota obrolan' },
      { key: 'chat.room.manage_settings', label: 'Mengatur obrolan' },
      { key: 'chat.room.view_history', label: 'Melihat riwayat obrolan' },
      { key: 'chat.room.attach_file', label: 'Melampirkan berkas ke obrolan' },
    ],
  },
];

export const BOARD_APPLICABLE_PERMISSION_KEYS = new Set(
  BOARD_PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key)),
);

export const WORKSPACE_ROLE_LABELS: Record<string, string> = {
  owner: 'Pemilik',
  admin: 'Admin',
  manager: 'Manajer',
  member: 'Anggota',
  viewer: 'Pembaca',
  limited_guest: 'Tamu Terbatas',
};

export const BOARD_ROLE_LABELS: Record<string, string> = {
  board_admin: 'Admin Papan',
  manager: 'Manajer',
  editor: 'Editor',
  commenter: 'Komentator',
  viewer: 'Pembaca',
  external_client: 'Klien Eksternal',
};

export const ACCESS_SCOPE_LABELS: Record<string, string> = {
  full_workspace: 'Seluruh Ruang Kerja',
  assigned_boards_only: 'Hanya Papan yang Diberikan',
};

export const BOARD_VISIBILITY_LABELS: Record<string, string> = {
  workspace: 'Ruang Kerja',
  private: 'Privat',
  assigned_only: 'Terbatas',
};

export const INVITATION_STATUS_LABELS: Record<string, string> = {
  pending: 'Menunggu',
  accepted: 'Diterima',
  revoked: 'Dicabut',
  expired: 'Kedaluwarsa',
};

export const MEMBER_STATUS_LABELS: Record<string, string> = {
  active: 'Aktif',
  suspended: 'Ditangguhkan',
  removed: 'Dihapus',
};
