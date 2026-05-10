// apps/worker/src/notifications/__tests__/notification-message-templates.test.ts

import { describe, expect, it } from 'vitest';
import {
  backupFailedFinalMessage,
  backupStartedMessage,
  backupSuccessMessage,
  cronFailureMessage,
  mediaFailedSummaryMessage,
  purgeBlockedMessage,
  purgeFailedMessage,
  purgeStartedMessage,
  purgeSuccessMessage,
  realtimeErrorSummaryMessage,
} from '../notification-message-templates.js';

describe('notification templates (Bahasa Indonesia)', () => {
  it('backup success memuat jumlah baris dan bulan Indonesia', () => {
    const msg = backupSuccessMessage({
      target_month: '2026-02',
      rows_exported: 12430,
      spreadsheet_url: 'https://docs.google.com/spreadsheets/x',
    });
    expect(msg).toContain('Februari 2026');
    expect(msg).toContain('12.430');
    expect(msg).toContain('https://docs.google.com/spreadsheets/x');
  });

  it('backup started memakai kata Pencadangan dan bulan Indonesia', () => {
    const msg = backupStartedMessage({ target_month: '2026-02' });
    expect(msg).toContain('Pencadangan dimulai');
    expect(msg).toContain('Februari 2026');
  });

  it('backup gagal final menyampaikan purge dibatalkan', () => {
    const msg = backupFailedFinalMessage({
      target_month: '2026-02',
      error_message: 'GAS_QUOTA_EXCEEDED',
    });
    expect(msg).toContain('gagal final');
    expect(msg).toContain('Purge dibatalkan');
  });

  it('purge success menyebut jumlah baris dihapus', () => {
    const msg = purgeSuccessMessage({ target_month: '2026-02', rows_deleted: 800 });
    expect(msg).toContain('Pembersihan berhasil');
    expect(msg).toContain('800');
    expect(msg).toContain('Februari 2026');
  });

  it('purge blocked menyebut backup belum sukses', () => {
    const msg = purgeBlockedMessage({
      target_month: '2026-02',
      reason: 'menunggu retry',
    });
    expect(msg).toContain('dibatalkan');
    expect(msg).toContain('pencadangan belum sukses');
  });

  it('purge failed + started berbahasa Indonesia', () => {
    expect(purgeStartedMessage({ target_month: '2026-02' })).toContain(
      'Pembersihan data historis',
    );
    expect(
      purgeFailedMessage({
        target_month: '2026-02',
        day_index: 2,
        error_message: 'query_error',
      }),
    ).toContain('gagal');
  });

  it('media summary menyebut sumber sementara', () => {
    const msg = mediaFailedSummaryMessage({
      failed_final_count: 3,
      failed_count: 1,
      succeeded_count: 5,
    });
    expect(msg).toContain('gagal final');
    expect(msg).toContain('R2 tetap menyimpan sumber sementara');
  });

  it('realtime summary memuat counter', () => {
    const msg = realtimeErrorSummaryMessage({
      published: 10,
      failed: 2,
      skipped: 1,
    });
    expect(msg).toContain('Publisher realtime');
    expect(msg).toContain('terkirim');
  });

  it('cron failure menyebut ekspresi dan job', () => {
    const msg = cronFailureMessage({
      cron: '*/5 * * * *',
      job: 'media_processor',
      error_message: 'error',
    });
    expect(msg).toContain('*/5 * * * *');
    expect(msg).toContain('media_processor');
  });
});
