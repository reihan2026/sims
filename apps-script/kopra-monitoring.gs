/**
 * SIMS ↔ sheet Monitoring VA — Google Apps Script Web App.
 *
 * Dipasang di spreadsheet Monitoring (Extensions → Apps Script), berjalan
 * sebagai pemilik spreadsheet. Hanya dua aksi:
 *   - read : kembalikan semua nilai tampil (display values) tab Monitoring VA
 *   - mark : tulis "Telah Di Input" ke kolom Status Maker untuk baris tertentu,
 *            SETELAH semua baris dicek isinya masih sama seperti saat export.
 *            Satu baris berbeda → tidak ada yang ditulis sama sekali.
 *
 *   - read_po : (SIMS → Update PO) baca nilai tampil satu tab spreadsheet PO
 *               dapur berdasarkan ID spreadsheet (+ gid tab). Hanya baca;
 *               butuh akun pemilik script punya akses ke spreadsheet itu.
 *               Setelah menambah aksi ini: Deploy → Manage deployments →
 *               edit deployment yang ada → Version: New version (URL tetap),
 *               lalu izinkan ulang akses Google Sheets bila diminta.
 *
 * Aksi tambahan (token TERPISAH, tidak membuka akses sheet):
 *   - notify_bgn : kirim email ke pemilik bahwa Dokumen BGN suatu hari siap
 *                  disetujui. Penerima diambil dari Script properties, bukan
 *                  dari permintaan; satu email per tanggal + versi dokumen;
 *                  maksimal 20 email per hari.
 *
 * Token rahasia & email TIDAK ditulis di sini (repo SIMS publik). Simpan di
 * Project Settings → Script properties:
 *   KOPRA_TOKEN   — untuk read/mark (Export Kopra)
 *   NOTIFY_TOKEN  — untuk notify_bgn (dipegang juga oleh akun tim dapur)
 *   NOTIFY_TO     — alamat email penerima notifikasi
 *
 * Deploy: Deploy → New deployment → Web app
 *   Execute as: Me · Who has access: Anyone
 * ("Anyone" perlu supaya SIMS di GitHub Pages bisa memanggil tanpa login
 *  Google; permintaan tanpa token yang benar ditolak.)
 */

var DEFAULT_TAB = 'Monitoring VA';
var STATUS_DONE = 'Telah Di Input';   // satu-satunya nilai yang boleh ditulis

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'notify_bgn') return _out(_notifyBgn(body));
    if (!_auth(body.token)) return _out({ ok: false, error: 'Token salah atau belum diset di Script properties (KOPRA_TOKEN).' });
    if (body.action === 'ping') return _out({ ok: true, pong: true });
    if (body.action === 'read') return _out(_read(body));
    if (body.action === 'mark') return _out(_mark(body));
    if (body.action === 'read_po') return _out(_readPo(body));
    return _out({ ok: false, error: 'Aksi tidak dikenal: ' + body.action });
  } catch (err) {
    return _out({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return _out({ ok: false, error: 'Gunakan POST dari SIMS.' });
}

function _auth(t) {
  var k = PropertiesService.getScriptProperties().getProperty('KOPRA_TOKEN');
  return !!k && typeof t === 'string' && t === k;
}

function _out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function _sheet(tab) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab || DEFAULT_TAB);
  if (!sh) throw new Error('Tab "' + (tab || DEFAULT_TAB) + '" tidak ditemukan.');
  return sh;
}

function _norm(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
}

function _read(body) {
  var sh = _sheet(body.tab);
  var lastRow = sh.getLastRow();
  var lastCol = Math.min(sh.getLastColumn(), 40);
  var values = lastRow > 0 ? sh.getRange(1, 1, lastRow, lastCol).getDisplayValues() : [];
  return { ok: true, tab: sh.getName(), lastRow: lastRow, values: values };
}

// body.sheet_id: ID spreadsheet PO; body.gid (opsional): ID tab; body.po_tab
// (opsional): nama tab cadangan bila gid kosong/tidak ketemu.
function _readPo(body) {
  var id = String(body.sheet_id || '');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(id)) return { ok: false, error: 'ID spreadsheet tidak valid.' };
  var ss = SpreadsheetApp.openById(id);
  var sh = null;
  if (body.gid !== undefined && body.gid !== null && body.gid !== '') {
    var gid = parseInt(body.gid, 10);
    ss.getSheets().forEach(function (x) { if (x.getSheetId() === gid) sh = x; });
  }
  if (!sh) sh = ss.getSheetByName(body.po_tab || 'PO Bahan Baku');
  if (!sh) return { ok: false, error: 'Tab PO tidak ditemukan di spreadsheet "' + ss.getName() + '".' };
  var lastRow = Math.min(sh.getLastRow(), 600);
  var lastCol = Math.min(sh.getLastColumn(), 20);
  var values = lastRow > 0 && lastCol > 0 ? sh.getRange(1, 1, lastRow, lastCol).getDisplayValues() : [];
  return { ok: true, title: ss.getName(), tab: sh.getName(), gid: sh.getSheetId(), values: values };
}

// body.status_header: nama kolom Status Maker (mis. "Status Maker/ Yayasan")
// body.checks: [{ row: 812, expect: { "Nama Penerima": "...", "Nominal": "Rp6.240.000", ... } }]
function _mark(body) {
  var checks = body.checks || [];
  if (!checks.length) return { ok: false, error: 'Tidak ada baris.' };
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Sheet sedang dipakai proses lain, coba lagi.' };
  try {
    var sh = _sheet(body.tab);
    var lastCol = Math.min(sh.getLastColumn(), 40);
    // Cari baris header: baris pertama (dari 30 teratas) yang memuat kolom status
    var top = sh.getRange(1, 1, Math.min(30, sh.getLastRow()), lastCol).getDisplayValues();
    var hdrRow = -1, hdr = null;
    for (var i = 0; i < top.length; i++) {
      if (top[i].map(_norm).indexOf(_norm(body.status_header)) >= 0) { hdrRow = i + 1; hdr = top[i].map(_norm); break; }
    }
    if (hdrRow < 0) return { ok: false, error: 'Kolom "' + body.status_header + '" tidak ditemukan di header.' };
    var statusCol = hdr.indexOf(_norm(body.status_header)) + 1;

    // 1. Cek SEMUA baris dulu
    var mismatches = [];
    checks.forEach(function (c) {
      var r = parseInt(c.row, 10);
      if (!(r > hdrRow) || r > sh.getLastRow()) { mismatches.push({ row: c.row, field: '(baris)', expect: '', actual: 'di luar data' }); return; }
      var vals = sh.getRange(r, 1, 1, lastCol).getDisplayValues()[0];
      Object.keys(c.expect || {}).forEach(function (h) {
        var ci = hdr.indexOf(_norm(h));
        if (ci < 0) { mismatches.push({ row: r, field: h, expect: c.expect[h], actual: '(kolom tidak ada)' }); return; }
        if (_norm(vals[ci]) !== _norm(c.expect[h])) mismatches.push({ row: r, field: h, expect: c.expect[h], actual: vals[ci] });
      });
      var cur = _norm(vals[statusCol - 1]);
      if (cur !== _norm(STATUS_DONE) && body.status_from && cur !== _norm(body.status_from)) {
        mismatches.push({ row: r, field: body.status_header, expect: body.status_from, actual: vals[statusCol - 1] });
      }
    });
    if (mismatches.length) return { ok: false, error: 'Isi sheet berubah sejak export — tidak ada yang ditulis.', mismatches: mismatches };

    // 2. Baru tulis
    var written = [];
    checks.forEach(function (c) {
      var r = parseInt(c.row, 10);
      sh.getRange(r, statusCol).setValue(STATUS_DONE);
      written.push(r);
    });
    SpreadsheetApp.flush();
    return { ok: true, written: written, value: STATUS_DONE };
  } finally {
    lock.releaseLock();
  }
}

// ----- Notifikasi Dokumen BGN -----
// body: { token, tgl:'2026-11-30', tgl_label, sig:'1.1.2.1', baris:[...teks], url, uji }
function _notifyBgn(body) {
  var P = PropertiesService.getScriptProperties();
  var tok = P.getProperty('NOTIFY_TOKEN'), to = P.getProperty('NOTIFY_TO');
  if (!tok || typeof body.token !== 'string' || body.token !== tok) return { ok: false, error: 'Token notifikasi salah atau NOTIFY_TOKEN belum diset di Script properties.' };
  if (!to) return { ok: false, error: 'NOTIFY_TO (email penerima) belum diset di Script properties.' };
  var tgl = String(body.tgl || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return { ok: false, error: 'Tanggal tidak valid.' };
  var sig = String(body.sig || '').replace(/[^0-9.]/g, '').slice(0, 40);
  var key = 'bgn_' + tgl + '_' + sig;
  if (!body.uji && P.getProperty(key)) return { ok: true, skip: true };
  var hari = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd');
  var dk = 'bgn_cnt_' + hari, n = parseInt(P.getProperty(dk) || '0', 10);
  if (n >= 20) return { ok: false, error: 'Batas 20 email notifikasi per hari tercapai.' };
  var t = function (x, m) { return String(x == null ? '' : x).replace(/[\r\n\t]+/g, ' ').slice(0, m || 200); };
  var url = String(body.url || '');
  if (!/^https:\/\/[\w.-]+\.github\.io\/[\w\/.-]*(\?bgn=\d{4}-\d{2}-\d{2})?$/.test(url)) url = '';
  var lines = (body.baris || []).slice(0, 15).map(function (x) { return '- ' + t(x, 220); });
  var label = t(body.tgl_label || tgl, 40);
  var subject = (body.uji ? '[Uji] ' : '') + 'SIMS: Dokumen BGN ' + label + ' siap disetujui';
  var text = (body.uji ? 'Ini email uji dari Setting Dokumen BGN.\n\n' : '') +
    'Keempat dokumen BGN ' + label + ' sudah diupload dan cocok dengan transfer Kopra.\n\n' +
    lines.join('\n') + '\n\n' + (url ? 'Buka untuk cek & setujui: ' + url + '\n' : '') +
    '\n— SIMS (email otomatis, tidak perlu dibalas)';
  MailApp.sendEmail({ to: to, subject: subject, body: text, name: 'SIMS' });
  if (!body.uji) P.setProperty(key, new Date().toISOString());
  P.setProperty(dk, String(n + 1));
  // Bersihkan penghitung hari-hari lalu
  P.getKeys().forEach(function (k) { if (k.indexOf('bgn_cnt_') === 0 && k !== dk) P.deleteProperty(k); });
  return { ok: true, sent: true, kuota: MailApp.getRemainingDailyQuota() };
}
