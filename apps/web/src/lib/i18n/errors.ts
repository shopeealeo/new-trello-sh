// apps/web/src/lib/i18n/errors.ts
//
// Pesan error Bahasa Indonesia. Terjemahan kode error backend dan
// kode error auth Firebase yang paling sering terjadi.

export const errorStrings = {
  generic: 'Terjadi kesalahan. Silakan coba lagi sebentar.',
  network:
    'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
  sessionExpired: 'Sesi Anda sudah berakhir. Silakan masuk kembali.',
  notInvited:
    'Akun Anda belum diundang ke aplikasi ini. Hubungi administrator untuk mendapatkan undangan.',
  providerNotAllowed: 'Hanya akun Google yang diizinkan untuk masuk.',
  emailNotVerified: 'Email Google Anda belum terverifikasi.',
  forbidden: 'Anda tidak memiliki izin untuk melakukan tindakan ini.',
  conflict: 'Data yang Anda ubah sudah diperbarui. Silakan muat ulang halaman.',
  validation: 'Data yang dimasukkan tidak valid.',
  accountSuspended:
    'Akun Anda dinonaktifkan. Hubungi administrator untuk bantuan.',
  popupClosed: 'Jendela masuk ditutup sebelum selesai. Silakan coba lagi.',
  popupBlocked:
    'Jendela masuk diblokir oleh peramban. Izinkan popup dari situs ini lalu coba lagi.',
  cancelled: 'Proses masuk dibatalkan.',
  configMissing:
    'Konfigurasi Firebase belum lengkap. Salin apps/web/.env.example ke apps/web/.env.local dan isi nilainya.',
} as const;

/** Kode error dari Worker (`{ok:false, error:{code}}`). */
export function translateApiErrorCode(code: string | undefined): string {
  switch (code) {
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
    case 'TOKEN_EXPIRED':
    case 'SESSION_NOT_INITIALIZED':
      return errorStrings.sessionExpired;
    case 'NOT_INVITED':
      return errorStrings.notInvited;
    case 'EMAIL_NOT_VERIFIED':
      return errorStrings.emailNotVerified;
    case 'PROVIDER_NOT_ALLOWED':
      return errorStrings.providerNotAllowed;
    case 'FORBIDDEN':
      return errorStrings.forbidden;
    case 'CONFLICT':
      return errorStrings.conflict;
    case 'VALIDATION_ERROR':
      return errorStrings.validation;
    default:
      return errorStrings.generic;
  }
}

/** Kode error Firebase Auth (mis. `auth/popup-closed-by-user`). */
export function translateFirebaseAuthCode(code: string | undefined): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return errorStrings.popupClosed;
    case 'auth/popup-blocked':
      return errorStrings.popupBlocked;
    case 'auth/network-request-failed':
      return errorStrings.network;
    case 'auth/user-disabled':
      return errorStrings.accountSuspended;
    case 'auth/user-cancelled':
      return errorStrings.cancelled;
    default:
      return errorStrings.generic;
  }
}
