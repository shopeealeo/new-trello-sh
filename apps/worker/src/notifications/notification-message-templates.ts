// apps/worker/src/notifications/notification-message-templates.ts
//
// Template pesan operasional Bahasa Indonesia. Hanya fungsi pure yang
// mengembalikan string; tidak menyentuh D1 atau Telegram API.

export interface BackupMessageContext {
  target_month: string;
  day_index?: number | null;
  total_attempts?: number | null;
  rows_exported?: number | null;
  error_message?: string | null;
  spreadsheet_url?: string | null;
}

export interface PurgeMessageContext {
  target_month: string;
  rows_deleted?: number | null;
  day_index?: number | null;
  error_message?: string | null;
  reason?: string | null;
}

export interface MediaMessageContext {
  failed_final_count?: number;
  failed_count?: number;
  succeeded_count?: number;
  error_message?: string | null;
}

export interface RealtimeMessageContext {
  published?: number;
  failed?: number;
  skipped?: number;
  error_message?: string | null;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const idx = Number.parseInt(m ?? '0', 10) - 1;
  const monthLabel = monthNames[idx] ?? m;
  return `${monthLabel} ${y}`;
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '-';
  try {
    return value.toLocaleString('id-ID');
  } catch {
    return String(value);
  }
}

function truncate(value: string | null | undefined, max = 200): string {
  if (!value) return '';
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

export function backupStartedMessage(ctx: BackupMessageContext): string {
  return `🟦 Pencadangan dimulai: data historis ${formatMonthLabel(
    ctx.target_month,
  )} sedang dikirim ke Google Sheets.`;
}

export function backupSuccessMessage(ctx: BackupMessageContext): string {
  const rows = formatNumber(ctx.rows_exported ?? 0);
  const url = ctx.spreadsheet_url ? `\nTautan: ${ctx.spreadsheet_url}` : '';
  return `✅ Pencadangan berhasil: data ${formatMonthLabel(
    ctx.target_month,
  )} sudah dikirim ke Google Sheets. Total ${rows} baris. Purge dapat dijalankan.${url}`;
}

export function backupFailedAttemptMessage(ctx: BackupMessageContext): string {
  const day = ctx.day_index ?? 1;
  return `⚠️ Pencadangan ${formatMonthLabel(
    ctx.target_month,
  )} gagal pada hari ke-${day}. Sistem akan mencoba ulang sesuai jadwal. Alasan: ${truncate(
    ctx.error_message,
  )}`;
}

export function backupFailedFinalMessage(ctx: BackupMessageContext): string {
  return `❌ Pencadangan gagal final: data ${formatMonthLabel(
    ctx.target_month,
  )} gagal dibackup setelah seluruh percobaan. Purge dibatalkan. Perlu pengecekan manual. Alasan: ${truncate(
    ctx.error_message,
  )}`;
}

// ---------------------------------------------------------------------------
// Purge
// ---------------------------------------------------------------------------

export function purgeStartedMessage(ctx: PurgeMessageContext): string {
  return `🟨 Pembersihan data historis ${formatMonthLabel(
    ctx.target_month,
  )} dimulai setelah pencadangan sukses.`;
}

export function purgeSuccessMessage(ctx: PurgeMessageContext): string {
  const rows = formatNumber(ctx.rows_deleted ?? 0);
  return `🧹 Pembersihan berhasil: ${rows} baris data historis ${formatMonthLabel(
    ctx.target_month,
  )} yang sudah dicadangkan berhasil dihapus dari D1.`;
}

export function purgeFailedMessage(ctx: PurgeMessageContext): string {
  const day = ctx.day_index ?? 1;
  return `⚠️ Pembersihan ${formatMonthLabel(
    ctx.target_month,
  )} gagal pada hari ke-${day}. Sistem akan mencoba ulang. Alasan: ${truncate(
    ctx.error_message,
  )}`;
}

export function purgeBlockedMessage(ctx: PurgeMessageContext): string {
  return `⛔ Pembersihan ${formatMonthLabel(
    ctx.target_month,
  )} dibatalkan karena pencadangan belum sukses. ${truncate(ctx.reason)}`;
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export function mediaFailedSummaryMessage(ctx: MediaMessageContext): string {
  const failed = ctx.failed_final_count ?? 0;
  const pending = ctx.failed_count ?? 0;
  return `⚠️ Pemroses media: ${failed} lampiran gagal final, ${pending} lampiran masih dalam antrean ulang. R2 tetap menyimpan sumber sementara.`;
}

// ---------------------------------------------------------------------------
// Realtime
// ---------------------------------------------------------------------------

export function realtimeErrorSummaryMessage(ctx: RealtimeMessageContext): string {
  return `⚠️ Publisher realtime: ${formatNumber(ctx.published)} terkirim, ${formatNumber(
    ctx.failed,
  )} gagal, ${formatNumber(ctx.skipped)} dilewati. ${
    ctx.error_message ? `Alasan: ${truncate(ctx.error_message)}` : ''
  }`.trim();
}

// ---------------------------------------------------------------------------
// Cron umum
// ---------------------------------------------------------------------------

export function cronFailureMessage(params: {
  cron: string;
  job: string;
  error_message: string;
}): string {
  return `⚠️ Cron bermasalah: job "${params.job}" pada jadwal ${params.cron} gagal. Alasan: ${truncate(
    params.error_message,
  )}`;
}
