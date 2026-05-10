/**
 * New Trello — Backup Web App (Google Apps Script).
 *
 * Tugas: menerima POST JSON dari Cloudflare Worker (Tahap 15), memvalidasi
 * shared secret, dan menulis tiap tabel ke satu sheet per target_month di
 * Spreadsheet yang ID-nya disimpan di Script Properties.
 *
 * Setup ringkas:
 *   1. Buat Google Sheet baru.
 *   2. Extensions → Apps Script. Ganti kode default dengan file ini.
 *   3. Project Settings → Script properties, tambah:
 *      - BACKUP_SHARED_SECRET  = nilai sama dengan GAS_BACKUP_SHARED_SECRET Worker
 *      - SPREADSHEET_ID        = ID Spreadsheet tempat data ditulis
 *      - (opsional) HEADER_FREEZE_ROW = 1
 *   4. Deploy → New deployment → Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone with the link
 *   5. Salin URL Web App ke secret Worker GAS_BACKUP_WEBAPP_URL
 *
 * PRINSIP KEAMANAN
 * - Secret TIDAK pernah dibalikkan ke response dan tidak pernah di-log.
 * - Validasi secret memakai constant-time compare.
 * - URL Web App mungkin terlihat dari history; gunakan shared secret untuk gate, bukan URL obscurity.
 * - Anggap payload ukuran besar: chunk per tabel jika perlu.
 */

// eslint-disable-next-line no-undef
function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = props.getProperty('BACKUP_SHARED_SECRET') || '';
    var spreadsheetId = props.getProperty('SPREADSHEET_ID') || '';
    if (!expectedSecret || !spreadsheetId) {
      return buildError_('GAS_NOT_CONFIGURED', 'BACKUP_SHARED_SECRET dan SPREADSHEET_ID wajib diisi.');
    }

    var headerSecret = e && e.parameter && e.parameter.secret;
    // Header X-Backup-Secret tidak selalu tersedia via Apps Script doPost;
    // fallback ke field body `secret`.
    var body = null;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (err) {
      return buildError_('PAYLOAD_MALFORMED', 'Body JSON tidak valid.');
    }
    var providedSecret = (body && body.secret) || headerSecret || '';
    if (!constantTimeEquals_(providedSecret, expectedSecret)) {
      return buildError_('INVALID_SECRET', 'Shared secret tidak cocok.');
    }

    var backupRunId = body.backup_run_id;
    var targetMonth = body.target_month;
    if (!backupRunId || !targetMonth) {
      return buildError_('PAYLOAD_MALFORMED', 'backup_run_id dan target_month wajib.');
    }
    var tables = Array.isArray(body.tables) ? body.tables : [];
    var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    var results = [];

    for (var i = 0; i < tables.length; i++) {
      var table = tables[i];
      if (!table || typeof table.table_name !== 'string') continue;
      var sheetName = truncate_(table.table_name + '_' + targetMonth, 100);
      var sheet = spreadsheet.getSheetByName(sheetName);
      if (!sheet) {
        sheet = spreadsheet.insertSheet(sheetName);
      }
      var columns = Array.isArray(table.columns) ? table.columns : [];
      var rows = Array.isArray(table.rows) ? table.rows : [];

      // Pastikan header selalu konsisten.
      sheet.clear();
      if (columns.length > 0) {
        sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
        sheet.setFrozenRows(1);
      }
      if (rows.length > 0 && columns.length > 0) {
        var values = rows.map(function (row) {
          return columns.map(function (col) {
            var v = row[col];
            if (v === null || v === undefined) return '';
            if (typeof v === 'object') return JSON.stringify(v);
            return v;
          });
        });
        sheet.getRange(2, 1, values.length, columns.length).setValues(values);
      }
      results.push({ table_name: table.table_name, row_count: rows.length });
    }

    var resp = {
      ok: true,
      spreadsheet_id: spreadsheetId,
      spreadsheet_url: spreadsheet.getUrl(),
      sheets: results,
    };
    return ContentService.createTextOutput(JSON.stringify(resp)).setMimeType(
      ContentService.MimeType.JSON,
    );
  } catch (err) {
    return buildError_('UNKNOWN', String(err && err.message ? err.message : err));
  }
}

function buildError_(code, message) {
  var resp = { ok: false, error: code, message: message };
  return ContentService.createTextOutput(JSON.stringify(resp)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function truncate_(value, max) {
  if (!value) return '';
  if (value.length <= max) return value;
  return value.substring(0, max);
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function setupBackupProperties(spreadsheetId, sharedSecret) {
  if (!spreadsheetId || !sharedSecret) {
    throw new Error('SPREADSHEET_ID dan BACKUP_SHARED_SECRET wajib diisi.');
  }
  PropertiesService.getScriptProperties().setProperties({
    SPREADSHEET_ID: String(spreadsheetId),
    BACKUP_SHARED_SECRET: String(sharedSecret),
  });
  return {
    ok: true,
    spreadsheet_id: String(spreadsheetId),
  };
}
