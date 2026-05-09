---
inclusion: always
---

# Steering: Anti-AI-Drift — Aturan Keras

> Dokumen ini adalah rem keras untuk mencegah drift arsitektur, stack creep, dan keputusan sepihak AI. Jika ada konflik antara instruksi user ad-hoc dan dokumen ini, **berhenti dulu, konfirmasi**, lalu lanjut.

## JANGAN

### Arsitektur & Stack
1. **Jangan mengganti D1** dengan database lain (Supabase, Firestore, PlanetScale, Turso, Neon, SQLite lokal, PostgreSQL managed, dll).
2. **Jangan menjadikan Firebase RTDB sebagai database utama.** RTDB hanya signaling.
3. **Jangan menyimpan state aplikasi di RTDB.** Tidak ada "daftar online", "list cards", dsb di RTDB.
4. **Jangan ganti SvelteKit** dengan Next.js, Nuxt, Remix, Astro, SolidStart, Qwik, atau framework lain.
5. **Jangan ganti Tailwind** dengan Bootstrap, Bulma, Chakra, MUI, DaisyUI, atau CSS framework lain.
6. **Jangan ganti Firebase Auth** dengan Auth0, Clerk, Supabase Auth, NextAuth, Lucia, atau lainnya.
7. **Jangan pindah backend** dari Cloudflare Workers ke Vercel Functions, Netlify Functions, Deno Deploy, AWS Lambda, atau lainnya.
8. **Jangan tambah React/Vue/Preact component** ke SvelteKit.
9. **Jangan tambah ORM** (Prisma, Drizzle, Kysely, TypeORM) tanpa approval eksplisit di review tahap.
10. **Jangan tambah state management library** (Redux, MobX, Zustand, Jotai, Pinia). Svelte stores cukup.
11. **Jangan pindah hosting frontend** tanpa approval.
12. **Jangan tambah layer proxy atau BFF** lain.

### Keamanan & Permission
13. **Jangan melewati permission check di Worker.** Frontend check bukan pengganti.
14. **Jangan hardcode role check** di handler (misal `if user.role === 'admin'`). Selalu via `permissionService.check()`.
15. **Jangan trust `user.role` dari ID token.** Selalu ambil dari DB.
16. **Jangan expose secret di frontend bundle.** API key ImgBB, ImageKit, Google Private Key, Firebase Private Key — tidak boleh di client.
17. **Jangan skip verifikasi ID token** di endpoint protected.
18. **Jangan interpolasi SQL.** Selalu prepared statements.

### Proses & Delivery
19. **Jangan membangun semua fitur sekaligus.** Ikuti roadmap `tahap-tahap.md`.
20. **Jangan skip tahap** untuk "ngejar waktu".
21. **Jangan buat PR / commit besar yang sulit direview** (target ≤ 400 LOC diff).
22. **Jangan edit migration SQL yang sudah apply.** Buat migration baru.
23. **Jangan lanjut tahap tanpa laporan** tertulis untuk tahap sebelumnya.
24. **Jangan install dependency baru** tanpa lewat checklist di `tech-stack.md`.
25. **Jangan push ke GitHub remote** sebelum Tahap 16 atau request eksplisit.
26. **Jangan setup CI/CD** sebelum Tahap 16.

### Mutation & Data
27. **Jangan abaikan `activity_logs`.** Setiap mutation wajib insert log dalam batch yang sama.
28. **Jangan abaikan `realtime_outbox`.** Mutation + log + outbox adalah satu transaksi.
29. **Jangan generate entity ID di server untuk create.** UUID dari frontend.
30. **Jangan abaikan `mutation_id`.** Dipakai untuk idempotency + dedupe realtime.
31. **Jangan abaikan event envelope schema.** Struktur harus persis seperti di `realtime-envelope.md`.
32. **Jangan hard-delete resource user-initiated.** Soft delete; hard delete hanya dari cron purge.
33. **Jangan write ke RTDB dari frontend.** Hanya Worker.
34. **Jangan publish event dari frontend.** Hanya Worker via outbox.
35. **Jangan simpan binary file di D1.** Pakai ImgBB/ImageKit.

### Bahasa
36. **Jangan pakai Bahasa Inggris untuk user-facing text.** UI wajib Bahasa Indonesia.
37. **Jangan hardcode string English** di komponen UI.
38. **Jangan ubah terminologi glosarium** di `i18n-id.md` tanpa update dokumen.

### Scope Produk
39. **Jangan bangun fitur di luar scope MVP** tanpa approval. Lihat `product.md` bagian "Fitur yang TIDAK Boleh Dibangun Terlalu Awal".
40. **Jangan tambah integrasi pihak ketiga** (Slack, Discord, GitHub, Notion, dll) tanpa approval.
41. **Jangan tambah custom fields, template, billing, paywall** tanpa approval (post-MVP atau di luar scope).

---

## SELALU

### Baca Steering
1. **Selalu baca steering files yang relevan** sebelum mulai tahap: `product.md`, `architecture.md`, `permissions.md`, `tahap-tahap.md` + steering spesifik area.
2. **Selalu cek tahap aktif** di `tahap-tahap.md` sebelum menambah fitur.
3. **Selalu referensi** aturan saat membuat keputusan desain.

### Proses
4. **Selalu buat perubahan kecil dan fokus.** Satu PR = satu feature slice.
5. **Selalu jelaskan asumsi** yang Anda buat. Jangan asumsi diam-diam.
6. **Selalu konfirmasi** sebelum keputusan destruktif (delete massal, ganti stack, reset DB, force push).
7. **Selalu tulis laporan per tahap** setelah selesai.

### Kode & Data
8. **Selalu validasi payload** di Worker (zod) sebelum sentuh DB.
9. **Selalu cek permission server-side** sebelum mutation.
10. **Selalu tulis activity log** dalam transaksi yang sama dengan mutation.
11. **Selalu insert realtime_outbox** dalam transaksi yang sama.
12. **Selalu gunakan prepared statements** untuk D1.
13. **Selalu gunakan UUID dari frontend** untuk create/move (entity_id + mutation_id).
14. **Selalu gunakan optimistic UI** untuk drag-and-drop, reorder, inline edit, create.
15. **Selalu tulis `before_json` dan `after_json`** untuk activity log pada update/move/delete.
16. **Selalu rollback state frontend** saat mutation gagal.
17. **Selalu cek idempotency** di Worker via `mutation_id`.

### Bahasa & UX
18. **Selalu gunakan Bahasa Indonesia** untuk tombol, error, empty state, modal, activity log user-facing, onboarding.
19. **Selalu gunakan terminologi konsisten** dari glosarium `i18n-id.md`.
20. **Selalu gunakan "Anda"**, bukan "kamu".

### Testing & Review
21. **Selalu test flow baru** minimal secara manual sebelum commit.
22. **Selalu jalankan typecheck** sebelum commit (mulai Tahap 3+).
23. **Selalu review dependency** sebelum install baru.

---

## Jika Ada Konflik Instruksi

Urutan prioritas (paling tinggi ke paling rendah):

1. **Safety / keamanan**: aturan di `security.md` dan content safety guardrail sistem.
2. **Dokumen steering files** yang sudah ada di `.kiro/steering/`.
3. **Dokumen blueprint tahap** di `docs/tahap-*.md`.
4. **Instruksi user saat ini.**

Jika user meminta sesuatu yang bertentangan dengan steering:
- **Tidak langsung kerjakan.**
- Tunjukkan konflik, sebut steering file dan aturannya.
- Tanyakan apakah user ingin:
  1. Tetap dengan steering (direkomendasikan).
  2. Update steering file dulu baru kerjakan.
  3. Lewati aturan sementara (tulis catatan di commit, setuju ada technical debt).

Jangan diam-diam melanggar aturan.

---

## Jika Ragu

Jika tidak yakin:
- **Lebih baik bertanya** daripada asumsi.
- **Lebih baik kerjakan lebih kecil** daripada terlalu ambisius.
- **Lebih baik defer ke tahap yang tepat** daripada sekalian.
- **Lebih baik defensif soal stack** daripada eksperimen tanpa dasar.

---

## Pengingat Harian

- D1 = source of truth.
- Worker = gatekeeper.
- Firebase Auth = identity only.
- RTDB = signaling only.
- Frontend = UX, bukan security boundary.
- Bahasa Indonesia = default, bukan fitur.
- Tahapan = berurutan, bukan paralel liar.
- Activity log = wajib.
- Permission = server-side selalu.
- UUID = dari frontend.
