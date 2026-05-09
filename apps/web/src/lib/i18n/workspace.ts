// apps/web/src/lib/i18n/workspace.ts

export const workspaceStrings = {
  switcher: {
    title: 'Ruang Kerja',
    placeholder: 'Pilih ruang kerja',
    empty: 'Belum ada ruang kerja.',
    master: 'Anda adalah Akun Master.',
  },
  dashboard: {
    welcome: (name: string) => `Selamat datang, ${name}.`,
    noWorkspacesTitle: 'Belum ada ruang kerja yang dapat diakses',
    noWorkspacesBodyMaster:
      'Anda adalah Akun Master. Fitur pembuatan ruang kerja akan tersedia pada Tahap 10.',
    noWorkspacesBodyGuest:
      'Akun Anda belum terhubung ke ruang kerja mana pun. Hubungi administrator untuk mendapatkan undangan.',
    pickWorkspace: 'Pilih ruang kerja di panel kiri untuk melihat papan.',
  },
  boardList: {
    title: 'Daftar Papan',
    empty: 'Belum ada papan di ruang kerja ini.',
    privateBadge: 'Privat',
    assignedBadge: 'Terbatas',
    workspaceBadge: 'Seluruh Ruang Kerja',
  },
  boardPlaceholder: {
    title: 'Papan siap dibuka',
    body:
      'Tampilan Kanban dengan daftar dan kartu akan diaktifkan pada Tahap 11. Halaman ini saat ini hanya menampilkan metadata papan.',
  },
  roleLabel: {
    owner: 'Pemilik',
    admin: 'Administrator',
    manager: 'Manajer',
    member: 'Anggota',
    viewer: 'Pembaca',
    limited_guest: 'Tamu Terbatas',
  },
  accessScopeLabel: {
    full_workspace: 'Seluruh Ruang Kerja',
    assigned_boards_only: 'Hanya Papan yang Diberikan',
  },
} as const;
