// apps/web/src/lib/i18n/auth.ts

export const authStrings = {
  loginPage: {
    title: 'Masuk ke New Trello',
    subtitle: 'Gunakan akun Google Anda untuk melanjutkan.',
    footer:
      'Dengan masuk, Anda menyetujui bahwa aktivitas Anda akan dicatat pada riwayat aktivitas.',
    googleButton: 'Masuk dengan Google',
  },
  notInvitedPage: {
    title: 'Akun Anda belum diundang',
    body:
      'Akun Google Anda belum terdaftar di New Trello. Mohon hubungi administrator untuk mendapatkan undangan.',
    switchAccount: 'Keluar dan coba akun lain',
  },
  acceptInvitationPage: {
    title: 'Terima Undangan',
    body:
      'Fitur terima undangan berbasis tautan akan tersedia pada tahap berikutnya. Untuk saat ini, masuk menggunakan akun Google sesuai email yang menerima undangan — undangan akan otomatis diklaim setelah Anda berhasil masuk.',
    goToLogin: 'Lanjutkan ke halaman masuk',
  },
  sessionLoading: {
    title: 'Menyiapkan sesi Anda',
    body: 'Mohon tunggu sebentar...',
  },
  signedInAs: 'Masuk sebagai',
  masterBadge: 'Akun Master',
} as const;
