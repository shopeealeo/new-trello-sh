#!/usr/bin/env node
// scripts/seed-master-accounts.mjs
//
// Seed (or print SQL for seeding) entries in D1 table `master_accounts`.
// Reads MASTER_ACCOUNT_EMAILS from environment (comma-separated), normalises
// each email to lowercase, generates a UUID per row, and either prints the
// INSERT SQL (default, safe) or executes it via wrangler.
//
// Usage:
//   MASTER_ACCOUNT_EMAILS="master@example.com,ops@example.com" \
//     node scripts/seed-master-accounts.mjs --print-sql
//
//   MASTER_ACCOUNT_EMAILS="master@example.com" \
//     node scripts/seed-master-accounts.mjs --execute --local
//
// Flags:
//   --print-sql   (default) Print INSERT statements to stdout, do nothing else.
//   --execute     Run wrangler d1 execute with the generated SQL.
//   --local       When combined with --execute, target the local D1 (dev).
//   --remote      When combined with --execute, target the remote (prod) D1.
//   --db=<name>   Override wrangler d1 database name. Defaults to 'new-trello'.
//
// NOTE:
//   * Real emails must never be committed into this repo. Pass them via env.
//   * `--execute` requires wrangler logged in and proper config.
//   * This script does NOT touch existing rows; it uses INSERT OR IGNORE so
//     seeding is idempotent across runs.

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const flags = {
  printSql: argv.includes('--print-sql'),
  execute: argv.includes('--execute'),
  local: argv.includes('--local'),
  remote: argv.includes('--remote'),
  db: (() => {
    const f = argv.find((a) => a.startsWith('--db='));
    return f ? f.slice('--db='.length) : 'new-trello';
  })(),
};

// Default behaviour is safe: print SQL, do nothing.
if (!flags.printSql && !flags.execute) {
  flags.printSql = true;
}

const raw = process.env.MASTER_ACCOUNT_EMAILS ?? '';
const emails = raw
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter((e) => e.length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

if (emails.length === 0) {
  console.error(
    'ERROR: MASTER_ACCOUNT_EMAILS kosong atau tidak berisi email valid. ' +
      'Contoh: MASTER_ACCOUNT_EMAILS="master@example.com" node scripts/seed-master-accounts.mjs --print-sql',
  );
  process.exit(1);
}

const now = Date.now();
const statements = emails.map((email) => {
  const id = randomUUID();
  // Use INSERT OR IGNORE against the partial unique index
  // ux_master_accounts_email_active WHERE status='active'. Duplicate emails
  // with status='active' will simply be ignored.
  return (
    `INSERT OR IGNORE INTO master_accounts (id, email, label, status, created_at) ` +
    `VALUES ('${id}', '${email.replace(/'/g, "''")}', 'seeded', 'active', ${now});`
  );
});

const sql = statements.join('\n') + '\n';

if (flags.printSql) {
  process.stdout.write(sql);
}

if (flags.execute) {
  if (!flags.local && !flags.remote) {
    console.error('ERROR: --execute butuh --local atau --remote.');
    process.exit(1);
  }
  const tmpFile = join(tmpdir(), `seed-master-accounts-${Date.now()}.sql`);
  writeFileSync(tmpFile, sql, 'utf8');
  try {
    const args = [
      'wrangler',
      'd1',
      'execute',
      flags.db,
      flags.local ? '--local' : '--remote',
      '--file',
      tmpFile,
    ];
    const result = spawnSync('npx', args, { stdio: 'inherit' });
    if (result.status !== 0) {
      console.error('ERROR: wrangler d1 execute gagal.');
      process.exit(result.status ?? 1);
    }
    console.error(`Seed selesai: ${emails.length} email diproses.`);
  } finally {
    try { unlinkSync(tmpFile); } catch { /* ignore */ }
  }
}
