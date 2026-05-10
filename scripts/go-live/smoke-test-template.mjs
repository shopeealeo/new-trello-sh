#!/usr/bin/env node
// scripts/go-live/smoke-test-template.mjs
//
// Cetak langkah smoke test Tahap 16.1. Tidak menjalankan curl otomatis
// untuk menghindari paparan secret lewat shell. Operator menjalankan
// langkah manual satu per satu.

const BASE = process.env.WORKER_URL ?? 'https://REPLACE_ME_WORKER_DOMAIN';

console.log(`# Smoke test production Tahap 16.1 (Worker URL: ${BASE}).`);
console.log('# Jalankan dari shell yang sudah punya secret di env lokal.');
console.log('# Nilai secret tidak dicetak oleh script ini.');
console.log('');

console.log('## 1. Login Google ke frontend');
console.log('  Buka frontend production di browser.');
console.log('  Login dengan akun master. Periksa /auth/session berhasil.');
console.log('');

console.log('## 2. Sinkronisasi access index RTDB');
console.log(`  curl -X POST "${BASE}/internal/realtime/sync-access-index" \\`);
console.log('    -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \\');
console.log('    -H "Content-Type: application/json" \\');
console.log(`    -d '{"scope":"all"}'`);
console.log('  (Gunakan $INTERNAL_JOB_SECRET dari env shell, bukan hardcode.)');
console.log('');

console.log('## 3. Publish realtime pending');
console.log(`  curl -X POST "${BASE}/internal/realtime/publish" \\`);
console.log('    -H "X-Realtime-Publisher-Secret: $REALTIME_PUBLISHER_SECRET"');
console.log('');

console.log('## 4. Media processor');
console.log(`  curl -X POST "${BASE}/internal/media/process" \\`);
console.log('    -H "X-Media-Processor-Secret: $MEDIA_PROCESSOR_SECRET" \\');
console.log('    -H "Content-Type: application/json" -d "{}"');
console.log('');

console.log('## 5. Backup manual');
console.log(`  curl -X POST "${BASE}/internal/jobs/run" \\`);
console.log('    -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \\');
console.log('    -H "Content-Type: application/json" \\');
console.log(`    -d '{"job":"backup"}'`);
console.log('');

console.log('## 6. Purge setelah backup verified');
console.log(`  curl -X POST "${BASE}/internal/jobs/run" \\`);
console.log('    -H "X-Internal-Job-Secret: $INTERNAL_JOB_SECRET" \\');
console.log('    -H "Content-Type: application/json" \\');
console.log(`    -d '{"job":"purge"}'`);
console.log('');

console.log('## 7. Query status D1 (hanya read)');
console.log('  npx wrangler d1 execute new-trello-prod --remote \\');
console.log('    --command "SELECT job_type, status, started_at FROM cron_job_runs ORDER BY started_at DESC LIMIT 10"');
console.log('');

console.log('## 8. Verifikasi Telegram notifikasi');
console.log('  Periksa grup/channel operator setelah menjalankan job di atas.');
console.log('  Dedupe 10 menit: pesan identik kedua ditandai status="skipped" dengan alasan="deduped".');
console.log('');

console.log('Jika semua langkah hijau, lanjut tag v1.0.0:');
console.log('  git tag -a v1.0.0 -m "New Trello v1.0.0 production verified"');
console.log('  git push origin v1.0.0');
