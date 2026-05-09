// apps/web/src/lib/i18n/common.ts
//
// Teks antarmuka berbahasa Indonesia yang dipakai di banyak tempat.
// Satu tempat untuk semua string — hindari hardcode di komponen.

export const commonStrings = {
  appName: 'New Trello',
  actions: {
    signIn: 'Masuk dengan Google',
    signOut: 'Keluar',
    retry: 'Coba Lagi',
    cancel: 'Batalkan',
    save: 'Simpan',
    back: 'Kembali',
    open: 'Buka',
    close: 'Tutup',
  },
  labels: {
    loading: 'Memuat...',
    loadingSession: 'Memuat sesi Anda...',
    signingIn: 'Sedang memproses masuk...',
    signingOut: 'Sedang keluar...',
  },
  navigation: {
    home: 'Beranda',
    workspaces: 'Ruang Kerja',
    boards: 'Papan',
    allBoards: 'Semua Papan',
  },
  empty: {
    noWorkspacesMaster:
      'Belum ada ruang kerja. Klik "Buat Ruang Kerja" untuk memulai.',
    noWorkspacesGuest:
      'Anda belum memiliki ruang kerja. Hubungi administrator untuk mendapatkan undangan.',
    noBoards:
      'Belum ada papan di ruang kerja ini. Klik "Buat Papan" untuk memulai.',
  },
} as const;
