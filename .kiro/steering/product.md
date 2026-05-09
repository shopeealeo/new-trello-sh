---
inclusion: always
---

# Steering: Produk New Trello

## Ringkasan Produk

**New Trello** adalah web app manajemen proyek real-time bergaya Kanban, terinspirasi dari Trello dan Cicle, tetapi dirancang ulang dengan penekanan pada:

- **Kontrol akses ketat** — hanya master account yang bisa membuat workspace (master account adalah daftar email tertentu, bukan super admin global).
- **Undangan granular** — undangan bisa ke seluruh workspace atau hanya ke satu board.
- **Permission server-side** — setiap aksi dicek di Cloudflare Worker.
- **Audit trail lengkap** — setiap mutation menulis activity log.
- **Realtime tanpa mengorbankan konsistensi** — D1 source of truth, RTDB hanya signaling.
- **Optimistic UI** — drag-and-drop terasa instan.
- **UI Bahasa Indonesia** — seluruh antarmuka pengguna dalam Bahasa Indonesia.

**New Trello bukan clone Trello.** Ini adalah Trello yang dirakit ulang untuk kebutuhan organisasi yang butuh kontrol akses perusahaan, auditability, dan kecepatan edge runtime.

## Target User

| Segmen | Kebutuhan |
| --- | --- |
| Tim internal (primary) | Kanban dengan kontrol akses ketat. |
| Manajer proyek | Visibility penuh, audit log, kontrol permission. |
| Kolaborator eksternal / klien | Hanya akses ke board tertentu. |
| Administrator workspace | Kelola role, member, aktivitas, backup. |
| Owner/founder | Kontrol penuh workspace. |

## Masalah yang Diselesaikan

1. Trello tradisional memungkinkan siapa saja membuat workspace → **hanya master account** yang boleh. (Master account ≠ super admin global; mereka hanya berhak membuat workspace, bukan melihat seluruh platform.)
2. Undangan kolaborator eksternal sering membocorkan seluruh workspace → **undangan bisa dibatasi ke board tertentu**.
3. Permission sering hanya dicek di frontend, bisa di-bypass → **permission selalu dicek di Worker**.
4. Audit log jarang lengkap → **setiap mutation wajib menulis activity_logs** dalam transaksi yang sama.
5. Real-time sering bentrok dengan konsistensi → **D1 source of truth, RTDB hanya signaling**.
6. UI berbahasa Inggris menyulitkan tim lokal → **seluruh UI Bahasa Indonesia**.
7. Drag-and-drop menunggu server terasa lambat → **optimistic UI dengan rollback on failure**.
8. Backup dan retensi data sering diabaikan → **Cron Trigger otomatis: backup bulanan ke Google Sheets + purge mingguan**.

## Diferensiasi dari Trello dan Cicle

| Aspek | Trello | Cicle | New Trello |
| --- | --- | --- | --- |
| Pembuatan workspace | Terbuka | Terbuka | Hanya master account |
| Undangan board-only | Tidak native | Terbatas | Native, first-class |
| Permission granular | Terbatas | Terbatas | Lengkap + override per user |
| Activity log | Ringkas | Ada | Lengkap + deep link + Bahasa Indonesia |
| Realtime | Proprietary | Proprietary | RTDB signaling + D1 source of truth |
| Arsitektur | Monolit cloud | Cloud | Edge-first (CF Workers + D1) |
| Bahasa UI | English-first | English-first | Bahasa Indonesia-first |

## Prinsip Produk

1. **Keamanan lebih penting daripada kenyamanan.** Deny by default, cek permission server-side selalu.
2. **Setiap perubahan dapat ditelusuri.** Tanpa activity log, mutation tidak dieksekusi.
3. **User tidak menunggu server untuk interaksi cepat.** Optimistic UI untuk drag-and-drop, create, dan reorder.
4. **RTDB tidak pernah jadi source of truth.** Frontend selalu reconcile via Worker.
5. **Bahasa Indonesia adalah default, bukan fitur tambahan.**
6. **UUID dibuat di frontend** untuk semua mutation create/move agar idempotent.
7. **Pengembangan bertahap.** Tidak ada fitur yang dibangun sekaligus.
8. **Edge-first.** Backend di Cloudflare Workers, database di D1.

## Batas MVP

MVP adalah sampai **Tahap 11** (Kanban MVP dengan optimistic UI). Di titik itu aplikasi sudah:

- Login Google + akses terkontrol master/invite.
- CRUD workspace oleh master.
- Invite workspace + board.
- CRUD board, list, card.
- Drag-and-drop Kanban optimistic.
- Activity log tertulis (meskipun UI belum lengkap).
- Permission engine aktif di semua endpoint.

Realtime full, command center, attachment, backup, analytics adalah **post-MVP** (Tahap 12–16).

## Fitur yang TIDAK Boleh Dibangun Terlalu Awal

Tidak boleh disentuh sebelum tahap yang sesuai:

- **Realtime & outbox** (sebelum Tahap 12)
- **Command Center** (sebelum Tahap 13)
- **Komentar & attachment UI** (sebelum Tahap 13/14)
- **Media upload ImgBB/ImageKit** (sebelum Tahap 14)
- **Cron backup & purge** (sebelum Tahap 15)
- **Google Sheets export** (sebelum Tahap 15)
- **Search global** (sebelum Tahap 13)
- **Analytics dashboard** (post-MVP)
- **Notifications email** (post-MVP)
- **Mobile app native** (tidak dalam scope)
- **Integrasi pihak ketiga (Slack, GitHub, dll)** (tidak dalam scope MVP)
- **Custom fields kartu** (tidak dalam scope MVP)
- **Template board** (tidak dalam scope MVP)
- **Billing/paywall** (tidak dalam scope MVP)

## Pengingat Non-Negotiable

- **Bahasa Indonesia** untuk semua user-facing text.
- **D1** tidak boleh diganti.
- **Firebase RTDB** tidak boleh jadi database utama.
- **Permission** selalu di Worker, tidak pernah hanya di frontend.
- **Activity log** wajib untuk setiap mutation.
