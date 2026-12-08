/**
 * Tahap 2.2 - Status periode per bulan di _CONFIG!STATUS_BLN_1..12: Draft -> Preview -> Final -> Locked.
 * - Naik status: siapa saja yang boleh membuka klien. Turun status (termasuk "Buka Kembali" dari Locked): hanya Super Admin, alasan wajib.
 * - Locked: server menolak semua penulisan ke bulan itu (wajibTerbuka_) dan baris bulan itu di tab input diberi proteksi.
 * - Laporan bulan yang belum Final/Locked diberi tanda DRAFT (lihat Laporan.js).
 * Semua perubahan status tercatat di _LOG klien. Fungsi berakhiran _ di bagian "logika murni" diuji di tests/periode.test.js.
 */
var STATUS_PERIODE = ['Draft', 'Preview', 'Final', 'Locked'];
var KUNCI_STATUS = 'STATUS_BLN_';
var DESK_KUNCI = 'WebApp LK: periode terkunci bulan ';
var TANDA_DRAFT = '[DRAFT] ';

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function ubahStatusPeriode(sesi, idKlien, bulan, statusBaru, alasan) {
  const u = wajibAktif_(sesi);
  const email = wajibAkses(sesi, idKlien);
  const m = Number(bulan);
  if (!(m >= 1 && m <= 12 && m === Math.floor(m))) throw new Error('Bulan tidak valid.');
  alasan = String(alasan || '').trim();
  const ss = bukaKlien_(idKlien);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    gantiStatus_(ss, email, m, statusBaru, alasan, u.role === 'Super Admin');
    SpreadsheetApp.flush();
    return { bulan: m, status: statusBaru };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- akses spreadsheet

/** Inti perubahan status; pemanggil wajib memegang script lock (dipakai juga oleh KoreksiFiskal.js). */
function gantiStatus_(ss, email, m, statusBaru, alasan, superAdmin) {
  const lama = statusPeriode_(bacaConfig_(ss), m);
  const mundur = cekUbahStatus_(lama, statusBaru, alasan, superAdmin);
  simpanConfig_(ss, KUNCI_STATUS + m, statusBaru, 'Status periode bulan ' + m + ': Draft/Preview/Final/Locked');
  bukaBaris_(ss, m);
  if (statusBaru === 'Locked') kunciBaris_(ss, m);
  catatLog_(ss, email, mundur ? 'buka kembali' : 'status periode', '_CONFIG', KUNCI_STATUS + m, lama, statusBaru, alasan);
}

/** Proteksi peringatan: pemilik (satu-satunya yang punya akses file) diperingatkan bila mengedit baris bulan terkunci. */
function kunciBaris_(ss, m) {
  const tz = ss.getSpreadsheetTimeZone(), tahun = tahunBuku_(ss);
  Object.keys(LAYOUT).forEach(function (n) {
    const sh = ss.getSheetByName(n);
    if (!sh) return;
    const nomor = [];
    bacaIsi_(sh).forEach(function (r, i) {
      const t = r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd') : String(r[1]);
      if (bulanDari_(t, tahun) === m) nomor.push(i + 2);
    });
    rentangBaris_(nomor).forEach(function (x) {
      sh.getRange(x[0], 1, x[1], sh.getMaxColumns()).protect().setDescription(DESK_KUNCI + m).setWarningOnly(true);
    });
  });
}

function bukaBaris_(ss, m) {
  ss.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { if (p.getDescription() === DESK_KUNCI + m) p.remove(); });
}

// ---------------------------------------------------------------- logika murni

function statusPeriode_(cfg, m) {
  const s = String(((cfg || {})[KUNCI_STATUS + m] || {}).nilai || '').trim();
  return STATUS_PERIODE.indexOf(s) === -1 ? 'Draft' : s;
}

/** Melempar Error bila perubahan tidak boleh. Kembalian: true bila status turun (Buka Kembali). */
function cekUbahStatus_(lama, baru, alasan, superAdmin) {
  const a = STATUS_PERIODE.indexOf(lama), b = STATUS_PERIODE.indexOf(baru);
  if (b === -1) throw new Error('Status periode harus Draft, Preview, Final, atau Locked.');
  if (a === b) throw new Error('Status periode sudah ' + baru + '.');
  if (b > a) return false;
  if (!superAdmin) throw new Error('Hanya Super Admin yang boleh membuka kembali / menurunkan status periode.');
  if (!String(alasan || '').trim()) throw new Error('Alasan membuka kembali periode wajib diisi.');
  return true;
}

/** Tolak penulisan bila salah satu bulan (1..12; 0 = di luar tahun buku, diabaikan) sudah Locked. */
function wajibTerbuka_(cfg, bulan) {
  const kunci = bulan.filter(function (m, i) { return m && bulan.indexOf(m) === i && statusPeriode_(cfg, m) === 'Locked'; });
  if (kunci.length) {
    throw new Error('Periode ' + kunci.map(function (m) { return NAMA_BULAN[m - 1]; }).join(', ') +
      ' sudah Locked: data bulan itu tidak bisa diubah. Minta Super Admin membuka kembali periode bila perlu koreksi.');
  }
}

/** Bulanan: bulan itu belum Final/Locked. Tahunan: ada bulan mana pun yang belum Final/Locked. */
function laporanDraft_(cfg, periode) {
  const bulan = periode === 'Tahunan' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [periode];
  return bulan.some(function (m) { return STATUS_PERIODE.indexOf(statusPeriode_(cfg, m)) < 2; });
}

/** Nomor baris urut naik -> [[awal, jumlah], ...] untuk baris yang bersambung. */
function rentangBaris_(nomor) {
  const out = [];
  nomor.forEach(function (n) {
    const akhir = out[out.length - 1];
    if (akhir && akhir[0] + akhir[1] === n) akhir[1]++;
    else out.push([n, 1]);
  });
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { statusPeriode_: statusPeriode_, cekUbahStatus_: cekUbahStatus_, wajibTerbuka_: wajibTerbuka_,
    laporanDraft_: laporanDraft_, rentangBaris_: rentangBaris_ };
}
