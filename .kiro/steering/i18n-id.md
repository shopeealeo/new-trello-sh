---
inclusion: always
---

# Steering: Bahasa Antarmuka (i18n-ID)

## Aturan Inti

1. **Semua teks user-facing wajib Bahasa Indonesia.** Ini bukan opsional.
2. **Kode tetap Bahasa Inggris** (variable, function, file, table, column, enum, permission key).
3. **Fallback bahasa tidak diperlukan.** Aplikasi Bahasa Indonesia-first. Multilingual adalah out-of-scope.
4. **Terminologi konsisten.** Satu konsep = satu terjemahan, jangan bolak-balik.

## Glosarium Terminologi

Selalu gunakan istilah Bahasa Indonesia berikut untuk user-facing text. Gunakan istilah Inggris untuk kode.

| Konsep (English) | UI Bahasa Indonesia | Kode (tetap Inggris) |
| --- | --- | --- |
| Workspace | Ruang Kerja | `workspace` |
| Board | Papan | `board` |
| List / Column | Daftar | `list` |
| Card | Kartu | `card` |
| Member | Anggota | `member` |
| Invite / Invitation | Undangan | `invitation` |
| Role | Peran | `role` |
| Permission | Izin | `permission` |
| Activity Log | Riwayat Aktivitas | `activity_log` |
| Audit Log | Catatan Audit | `audit_log` |
| Attachment | Lampiran | `attachment` |
| Comment | Komentar | `comment` |
| Label | Label | `label` |
| Due date | Tenggat | `due_date` |
| Archive | Arsipkan / Arsip | `archive` |
| Restore | Pulihkan | `restore` |
| Delete | Hapus | `delete` |
| Move | Pindahkan | `move` |
| Edit / Update | Ubah | `update` |
| Create | Buat | `create` |
| Owner | Pemilik | `owner` |
| Admin | Administrator | `admin` |
| Manager | Manajer | `manager` |
| Member (role) | Anggota | `member` |
| Viewer | Pembaca | `viewer` |
| Limited guest | Tamu Terbatas | `limited_guest` |
| Sign in / Login | Masuk | `sign_in` |
| Sign out / Logout | Keluar | `sign_out` |
| Search | Cari | `search` |
| Export | Ekspor | `export` |
| Import | Impor | `import` |
| Backup | Pencadangan | `backup` |
| Dashboard | Dasbor | `dashboard` |
| Settings | Pengaturan | `settings` |
| Notifications | Notifikasi | `notification` |
| Profile | Profil | `profile` |
| Account | Akun | `account` |
| Master account | Akun Master | `master_account` |
| Platform admin (konsep, belum aktif) | Administrator Platform | `platform_admin` |
| Access scope | Cakupan Akses | `access_scope` |
| Full workspace (scope) | Seluruh Ruang Kerja | `full_workspace` |
| Assigned boards only | Hanya Papan yang Diberikan | `assigned_boards_only` |
| Save | Simpan | `save` |
| Cancel | Batalkan | `cancel` |
| Confirm | Konfirmasi | `confirm` |
| Discard | Buang | `discard` |
| Retry | Coba Lagi | `retry` |
| Undo | Urungkan | `undo` |
| Loading | Memuat | (keyword UI) |
| Offline | Luring | (keyword UI) |
| Online | Daring | (keyword UI) |

## Contoh String UI

### Tombol
- **Masuk dengan Google**
- **Keluar**
- **Buat Papan Baru**
- **Undang Anggota**
- **Simpan Perubahan**
- **Batalkan**
- **Hapus**
- **Pulihkan**
- **Arsipkan**
- **Pindahkan**
- **Unggah Lampiran**
- **Kirim Komentar**
- **Salin Tautan**

### Pesan Error

- Belum diundang: *"Akun Anda belum diundang ke aplikasi ini."*
- Email undangan tidak cocok: *"Undangan ini ditujukan untuk email lain. Silakan masuk dengan email yang sesuai."*
- Sesi berakhir: *"Sesi Anda telah berakhir. Silakan masuk kembali."*
- Permission denied: *"Anda tidak memiliki izin untuk melakukan tindakan ini."*
- Version conflict: *"Kartu ini sudah diperbarui oleh pengguna lain. Data telah disegarkan."*
- Network offline: *"Tidak ada koneksi. Perubahan akan dikirim ulang saat kembali online."*
- Server error 5xx: *"Terjadi kesalahan di server. Silakan coba lagi sebentar."*
- Validation error: *"Data yang dimasukkan tidak valid: {detail}."*
- Rate limit: *"Terlalu banyak permintaan. Mohon tunggu sebentar."*
- Upload gagal: *"Unggahan gagal. Silakan coba lagi."*
- File terlalu besar: *"Ukuran file melebihi batas maksimum 10 MB."*
- Tipe file ditolak: *"Tipe file tidak diizinkan."*
- Email tidak valid: *"Format email tidak valid."*
- Ruang kerja tidak ditemukan: *"Ruang kerja tidak ditemukan."*

### Empty State

- Belum ada ruang kerja (non-master): *"Anda belum memiliki ruang kerja. Hubungi administrator untuk mendapatkan undangan."*
- Belum ada ruang kerja (master): *"Belum ada ruang kerja. Klik *Buat Ruang Kerja* untuk memulai."*
- Belum ada papan: *"Belum ada papan di ruang kerja ini. Klik *Buat Papan* untuk memulai."*
- Belum ada daftar: *"Belum ada daftar. Klik *Tambah Daftar* untuk memulai."*
- Belum ada kartu: *"Belum ada kartu di daftar ini."*
- Belum ada anggota: *"Belum ada anggota. Klik *Undang Anggota* untuk menambahkan."*
- Belum ada undangan: *"Belum ada undangan aktif."*
- Belum ada aktivitas: *"Belum ada aktivitas tercatat."*
- Belum ada lampiran: *"Belum ada lampiran di kartu ini."*
- Belum ada komentar: *"Belum ada komentar."*
- Belum ada hasil pencarian: *"Tidak ada hasil yang cocok dengan pencarian Anda."*

### Konfirmasi Destructive

- Hapus papan: *"Apakah Anda yakin ingin menghapus papan ini? Tindakan ini tidak dapat dibatalkan."*
- Hapus kartu: *"Hapus kartu *{title}*? Kartu akan dapat dipulihkan dari arsip selama 30 hari."*
- Hapus anggota: *"Keluarkan *{name}* dari ruang kerja ini?"*
- Cabut undangan: *"Cabut undangan untuk *{email}*?"*

### Modal Undangan

- Judul: **Undang Anggota ke {Ruang Kerja | Papan}**
- Input email: *Alamat email Gmail*
- Pilih peran: *Pilih peran*
- Pilih cakupan akses: *Cakupan akses*
  - Opsi: *Seluruh Ruang Kerja* / *Hanya Papan yang Diberikan*
- Pesan opsional: *Pesan untuk penerima (opsional)*
- Tombol: **Kirim Undangan** / **Batalkan**
- Success toast: *"Undangan berhasil dikirim ke {email}."*

### Pengaturan Peran & Izin

- Judul halaman: **Pengaturan Peran & Izin**
- Kolom tabel: *Anggota* | *Peran* | *Cakupan Akses* | *Aksi*
- Dropdown peran: *Pemilik, Administrator, Manajer, Anggota, Pembaca, Tamu Terbatas*
- Toggle izin: **Izinkan** / **Tolak** / **Default Peran**
- Konfirmasi perubahan: *"Perubahan izin akan langsung diterapkan dan dicatat di riwayat aktivitas."*

### Halaman Login

- Judul: **Masuk ke New Trello**
- Subjudul: *Masuk dengan akun Google Anda untuk melanjutkan*
- Tombol: **Masuk dengan Google**
- Footer: *Dengan masuk, Anda menyetujui Syarat Layanan dan Kebijakan Privasi.* (placeholder, link disiapkan Tahap 16)

### Halaman "Akun Belum Diundang"

- Judul: **Akun Anda belum diundang**
- Isi: *"Akun Google Anda belum terdaftar di New Trello. Mohon hubungi administrator untuk mendapatkan undangan."*
- Tombol: **Keluar dan coba akun lain**

### Halaman Terima Undangan

- Judul: **Terima Undangan**
- Isi: *"Anda diundang oleh {nama_pengundang} untuk bergabung ke {nama_ruang_kerja} sebagai {peran}."*
- Tombol: **Terima Undangan** / **Tolak**
- Setelah accepted: *"Selamat datang di {nama_ruang_kerja}!"*

### Activity Log

Contoh render (lihat juga `activity-log.md`):

- **Andi** membuat kartu *Desain landing* di daftar **Ide**.
- **Andi** memindahkan kartu *Desain landing* dari **Ide** ke **Sedang Dikerjakan**.
- **Budi** mengarsipkan kartu *Desain landing*.
- **Citra** menghapus kartu *Desain landing*.
- **Eka** menugaskan **Dedi** ke kartu *Desain landing*.
- **Fani** mengomentari kartu *Desain landing*: "Mohon revisi warna".
- **Admin** mengirim undangan ke **b@x.com** untuk papan ini.
- **b@x.com** menerima undangan.
- **Admin** memberi izin **Mengedit kartu** kepada **Dedi** di papan ini.
- **Admin** mengembalikan izin default untuk **Dedi** di papan ini.

## Panduan Gaya Bahasa

1. **Sopan dan singkat.** Hindari kalimat panjang berbelit.
2. **Gunakan "Anda"** untuk menyebut pengguna, bukan "kamu".
3. **Gunakan kata kerja aktif** di tombol: *Buat*, *Kirim*, *Simpan*, bukan *Pembuatan*, *Pengiriman*.
4. **Tanda baca konsisten.** Kalimat error diakhiri titik. Tombol tidak perlu tanda baca.
5. **Angka dan tanggal**: format Indonesia (*9 Mei 2026*), bukan ISO. Untuk relatif: *5 menit lalu*, *kemarin*, *minggu lalu*.
6. **Waktu 24 jam** untuk tampilan: *14.30*, bukan *2:30 PM*.
7. **Mata uang** (jika kelak ada): *Rp 1.000.000*.
8. **Hindari campur bahasa** di satu kalimat (no "Save perubahan"). Gunakan *"Simpan perubahan"*.
9. **Istilah teknis yang sudah umum di Bahasa Indonesia** tetap dipertahankan: *email*, *link*, *upload* (meski kadang diganti *unggah*). Prioritaskan yang user paham, tapi pilih satu dan konsisten. Tabel glosarium di atas adalah sumber kebenaran.
10. **Jangan menerjemahkan nama produk**: "New Trello" tetap "New Trello".

## Lokasi String di Kode

Rekomendasi struktur (Tahap 9+):

```
apps/web/src/lib/i18n/
├── common.ts         // tombol, label generik
├── errors.ts         // pesan error
├── empty-states.ts
├── auth.ts           // login, invitation page
├── workspace.ts
├── board.ts
├── card.ts
├── activity.ts       // renderer activity log action → string
└── index.ts          // re-export
```

String di-define sebagai konstanta atau fungsi untuk placeholder:

```ts
export const t = {
  common: {
    save: 'Simpan',
    cancel: 'Batalkan',
    delete: 'Hapus',
  },
  errors: {
    permissionDenied: 'Anda tidak memiliki izin untuk melakukan tindakan ini.',
    sessionExpired: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
  },
  card: {
    deleteConfirm: (title: string) =>
      `Hapus kartu *${title}*? Kartu akan dapat dipulihkan dari arsip selama 30 hari.`,
  },
};
```

Tidak pakai library i18n (`svelte-i18n`, `@inlang`, dll) untuk sekarang. Hemat dependency; struktur constant cukup sampai Tahap 16.

## Accessibility Bahasa

- `html lang="id"` di `app.html`.
- `aria-label`, `aria-describedby`, `title` pakai Bahasa Indonesia.
- Error message untuk screen reader: identik dengan tampilan visual.
- Placeholder input: Bahasa Indonesia (*"Masukkan alamat email"*).

## Larangan

1. **Jangan hardcode string English** di komponen UI, meski terlihat sementara. Review wajib reject.
2. **Jangan pakai Google Translate** untuk menghasilkan string (hasilnya sering kaku). Tulis manual.
3. **Jangan ganti terminologi** yang sudah di tabel glosarium tanpa update dokumen ini.
4. **Jangan tambah bahasa lain** tanpa approval.
