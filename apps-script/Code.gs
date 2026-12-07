/**
 * Sổ Thu Chi – backend Google Apps Script
 * ------------------------------------------------------------
 * Dán toàn bộ file này vào Extensions > Apps Script của Google Sheet,
 * ĐỔI mã PIN bên dưới, rồi Deploy > New deployment > Web app
 *   - Execute as: Me
 *   - Who has access: Anyone
 * Copy URL web app (kết thúc bằng /exec) dán vào app: Khác > Kết nối Google Sheets.
 */

const PIN = '123456'; // <-- ĐỔI THÀNH MÃ PIN CỦA BẠN (4–8 chữ số hoặc chữ)

const TABLES = ['accounts', 'categories', 'transactions', 'savings', 'budgets', 'recurring'];

function doGet() {
  return out_({ ok: true, app: 'so-thu-chi', message: 'Backend Sổ Thu Chi đang chạy. Dùng POST để truy cập dữ liệu.' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: 'BAD_REQUEST' });
  }
  if (String(req.pin || '') !== String(PIN)) {
    Utilities.sleep(800); // làm chậm việc dò PIN
    return out_({ ok: false, error: 'PIN_SAI' });
  }
  try {
    if (req.action === 'ping') return out_({ ok: true });
    if (req.action === 'load') return out_({ ok: true, data: loadAll_() });
    if (req.action === 'sync') {
      const lock = LockService.getScriptLock();
      lock.waitLock(25000);
      try {
        applyOps_(req.ops || []);
      } finally {
        lock.releaseLock();
      }
      return out_({ ok: true, data: loadAll_() });
    }
    return out_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1).setValue('id');
    sh.setFrozenRows(1);
    // Định dạng văn bản thuần để Sheets không tự đổi chuỗi ngày/ghi chú thành Date
    sh.getRange('A:Z').setNumberFormat('@');
  }
  return sh;
}

function readTable_(name) {
  const sh = sheet_(name);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const rows = lastRow > 1 ? sh.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
  return { sh, headers, rows };
}

function cellOut_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm');
  return v;
}

function loadAll_() {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const data = {};
  TABLES.forEach(function (t) {
    const tb = readTable_(t);
    data[t] = tb.rows
      .filter(function (r) { return r[0] !== '' && r[0] !== null; })
      .map(function (r) {
        const o = {};
        tb.headers.forEach(function (h, i) {
          if (h && r[i] !== '' && r[i] !== null) o[h] = cellOut_(r[i], tz);
        });
        return o;
      });
  });
  return data;
}

function applyOps_(ops) {
  const byTable = {};
  ops.forEach(function (op) {
    if (TABLES.indexOf(op.t) < 0) return;
    (byTable[op.t] = byTable[op.t] || []).push(op);
  });
  Object.keys(byTable).forEach(function (t) {
    const tb = readTable_(t);
    const headers = tb.headers.slice();
    let rows = tb.rows.slice();
    const index = {};
    rows.forEach(function (r, i) { index[String(r[0])] = i; });

    byTable[t].forEach(function (op) {
      if (op.op === 'd') {
        const i = index[String(op.id)];
        if (i !== undefined) rows[i] = null;
        return;
      }
      const rec = op.r || {};
      if (!rec.id) return;
      Object.keys(rec).forEach(function (k) {
        if (headers.indexOf(k) < 0) headers.push(k);
      });
      const row = headers.map(function (h) {
        const v = rec[h];
        return v === undefined || v === null ? '' : v;
      });
      const i = index[String(rec.id)];
      if (i !== undefined && rows[i] !== null) {
        rows[i] = row;
      } else {
        index[String(rec.id)] = rows.length;
        rows.push(row);
      }
    });

    rows = rows.filter(function (r) { return r !== null; }).map(function (r) {
      const full = r.slice(0, headers.length);
      while (full.length < headers.length) full.push('');
      return full;
    });

    const sh = tb.sh;
    sh.clearContents();
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (rows.length) {
      const rng = sh.getRange(2, 1, rows.length, headers.length);
      // Cột chữ giữ dạng văn bản; cột số vẫn là số để bạn cộng trừ được trong Sheets
      const formats = rows.map(function (r) {
        return r.map(function (v) {
          if (typeof v !== 'number') return '@';
          return Number.isInteger(v) ? '#,##0' : '#,##0.0###';
        });
      });
      rng.setNumberFormats(formats);
      rng.setValues(rows);
    }
  });
}

/** Chạy hàm này 1 lần trong trình soạn Apps Script để tạo sẵn các sheet (không bắt buộc). */
function setup() {
  TABLES.forEach(sheet_);
}
