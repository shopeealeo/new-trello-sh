# Release Notes — New Trello v1.0.0

Tanggal: 10 Mei 2026 (direncanakan untuk tag setelah verifikasi production).

> **Catatan tag:** tag `v1.0.0` dibuat hanya setelah operator menyelesaikan
> seluruh langkah di [`docs/tahap-16-1-go-live-setup.md`](./tahap-16-1-go-live-setup.md)
> dan semua smoke test produksi hijau. Lihat bab 21 di dokumen tersebut
> untuk daftar syarat.

## Highlights

- **Kanban MVP** dengan drag-and-drop optimistic (Tahap 11).
- **Kontrol akses ketat**: Akun Master, undangan workspace + board, override
  izin papan, permission engine server-side (Tahap 3, 6, 7, 8).
- **Realtime ringan** via Firebase RTDB signaling + outbox pattern
  (Tahap 12). D1 tetap source of truth.
- **Riwayat Aktivitas + Pusat Perintah (Cmd+K) + Komentar kartu teks**
  dalam Bahasa Indonesia (Tahap 13).
- **Upload lampiran** dari kamera HP atau berkas; R2 sementara → ImgBB
  canonical, ImageKit fallback, retry 3x/hari × 7 hari (Tahap 14).
- **Operasi otomatis**: cron realtime publisher, cron media processor,
  backup bulanan D1 → Google Sheets via Apps Script, purge setelah backup
  sukses, notifikasi Telegram (Tahap 15).
- **Production readiness**: RTDB rules hardening dengan access index,
  rate limit ringan, security headers, dedupe Telegram, verifikasi backup
  (Tahap 16).

## Stack final

- Frontend: SvelteKit + Tailwind + TypeScript strict, hosted di
  Cloudflare Pages, adapter-auto (mendeteksi Cloudflare).
- Backend: Cloudflare Workers + Hono + jose.
- Database: Cloudflare D1.
- Media staging: Cloudflare R2. Canonical: ImgBB / ImageKit.
- Auth: Firebase Auth (Google).
- Realtime signaling: Firebase Realtime Database.
- Backup export: Google Sheets via Google Apps Script Web App.
- Operational notification: Telegram Bot.

Tidak ada dependency tambahan besar di Tahap 16.

## Batasan MVP

- **Chat room internal runtime**: schema sudah siap, tapi UI belum.
- **Telegram photo routing per-label**: schema + job type sudah siap, UI +
  dispatcher routing tidak aktif.
- **Analytics dashboard**: tabel `analytics_snapshots` ada, UI belum.
- **Custom fields kartu, template board, billing**: di luar scope MVP.
- **Mobile app native**: tidak dalam scope.
- **Attachment di komentar kartu**: dinonaktifkan agar scope kecil.

## Known issues

- Access index RTDB disinkronisasi lewat endpoint manual
  `/internal/realtime/sync-access-index`. Perubahan keanggotaan belum
  auto-trigger sync.
- Backup verifikasi bergantung pada GAS mengembalikan `sheets[].row_count`.
  Jika diubah dan tidak mengirim detail, purge aman dilewati tetapi
  perlu investigasi.
- Rate limit in-memory per Worker isolate. Untuk trafik tinggi,
  tambahkan Cloudflare Rate Limiting Rule di dashboard.
- `wrangler dev` tidak menjalankan cron. Uji via endpoint internal.

## Setup requirements

Ringkas:

- Cloudflare account dengan Workers Paid / Workers Free (cron requires Paid
  for custom schedules beyond 1 per day; cek kuota).
- D1 database (`new-trello-prod`) + R2 bucket (`new-trello-media-prod`).
- Firebase project dengan Auth Google enabled + Realtime Database + service
  account untuk publisher.
- Google Account dengan Apps Script + Sheets.
- Telegram bot via @BotFather + chat_id operator.
- ImgBB API key + ImageKit public/private key.

Detail perintah: `docs/tahap-16-production-readiness.md` dan
`docs/production-runbook.md`.

## Security notes

- Seluruh secret di Worker Secret atau dashboard Pages; tidak ada yang di
  repo.
- CORS whitelist spesifik (tidak ada wildcard produksi).
- CSP frontend belum ketat karena Firebase Auth popup; tambahkan policy
  eksplisit di iterasi operasi jika diperlukan.
- RTDB rules produksi menolak semua write dari klien.
- R2 tidak publik; akses file lewat Worker proxy ter-autentikasi.
- Bot token Telegram tidak pernah di-log.

## Operational notes

- Snapshot D1 mingguan direkomendasikan (`wrangler d1 export`).
- Rotasi secret setiap 90 hari untuk Telegram, ImgBB, ImageKit, GAS.
- Monitor jumlah `cron_job_runs` status `failed` dan
  `telegram_notification_logs` status `failed`.
- Saat membuat workspace/board baru atau migrasi membership massal,
  jalankan sync-access-index RTDB.

## Upgrade path ke versi berikutnya

Tidak ada breaking change direncanakan. Pengembangan pasca v1.0.0 akan
fokus pada:

- UI polish + QA manual.
- CI/CD GitHub Actions (`typecheck`, `test`, `build:web`, `build:worker`).
- Auto-sync RTDB access index saat mutation membership.
- Chat room runtime penuh + Telegram photo routing user-facing.
- Auth CSP produksi lebih ketat.
- Analytics dashboard.
