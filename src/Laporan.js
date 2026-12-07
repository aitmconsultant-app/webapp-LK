/**
 * Tahap 1.8 - Laporan utuh (baca-saja di WebApp).
 * Satu set rumus melayani semua tampilan: script hanya mengisi PROFIL!B16 (periode) & B17 (format),
 * lalu menyembunyikan kolom yang tidak dipakai dan tab CALK untuk laporan bulanan.
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/laporan.test.js.
 */
var TAB_ARUS = ['HPP', 'HPP_PRODUKSI', 'LABA_RUGI', 'BEBAN', 'MUTASI_KAS', 'EKUITAS']; // kolom C bulan ini, D akumulasi
// Urutan Bagan 3: HPP -> LR -> NRC -> BY -> AT -> LMK -> Ekuitas -> CALK.
var URUTAN_LAPORAN = [['HPP', 'HPP'], ['HPP_PRODUKSI', 'HPP Produksi'], ['LABA_RUGI', 'Laba Rugi'], ['NERACA', 'Neraca'],
  ['BEBAN', 'Beban Usaha'], ['ASET_TETAP', 'Aset Tetap'], ['MUTASI_KAS', 'Mutasi Kas'], ['EKUITAS', 'Ekuitas'], ['CALK', 'CALK']];

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function muatLaporan(idKlien, periode, format) {
  wajibPemilik();
  const p = validasiPeriode_(periode, format);
  const ss = bukaKlien_(idKlien);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const profil = ss.getSheetByName('PROFIL');
    profil.getRange('B16:B17').setValues([[p.periode], [p.format]]);
    aturTampilan_(ss, p);
    SpreadsheetApp.flush();
    const laporan = [];
    URUTAN_LAPORAN.forEach(function (t) {
      const sh = ss.getSheetByName(t[0]);
      if (sh && !sh.isSheetHidden()) laporan.push(Object.assign({ tab: t[0], nama: t[1] }, bacaLaporan_(sh)));
    });
    const cek = ss.getSheetByName('CEK_KESEHATAN');
    return { periode: p.periode, format: p.format, laporan: laporan, cek: cek ? bacaCek_(cek) : [] };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- akses spreadsheet

function aturTampilan_(ss, p) {
  const k = kolomTampil_(p);
  TAB_ARUS.forEach(function (n) { const sh = ss.getSheetByName(n); if (sh) tampilkan_(sh, k.arus); });
  const nrc = ss.getSheetByName('NERACA');
  if (nrc) tampilkan_(nrc, k.neraca);
  const calk = ss.getSheetByName('CALK');
  if (calk) { if (k.calk) calk.showSheet(); else calk.hideSheet(); }
}

function tampilkan_(sh, kolom) {
  Object.keys(kolom).forEach(function (c) {
    if (kolom[c]) sh.showColumns(+c); else sh.hideColumns(+c);
  });
}

/** Baris 1-3 judul, baris 5 header, baris 6+ isi; ASET_TETAP: header baris 1. Kolom tersembunyi & baris kosong dibuang. */
function bacaLaporan_(sh) {
  const nilai = sh.getDataRange().getDisplayValues();
  const lebar = nilai[0].length;
  const tampil = [];
  for (let c = 1; c <= lebar; c++) if (!sh.isColumnHiddenByUser(c)) tampil.push(c - 1);
  const ambil = function (r) { return tampil.map(function (c) { return r[c]; }); };
  const proses = sh.getName() === 'ASET_TETAP';
  const judul = proses ? ['Daftar Aset Tetap & Penyusutan'] : nilai.slice(0, 3).map(function (r) { return r[0]; }).filter(String);
  const isi = nilai.slice(proses ? 1 : 5).map(ambil).filter(adaIsi_);
  return { judul: judul, header: ambil(nilai[proses ? 0 : 4]), baris: isi };
}

function bacaCek_(sh) {
  return sh.getRange(6, 1, Math.max(1, sh.getLastRow() - 5), 6).getDisplayValues()
    .filter(function (r) { return r[1]; })
    .map(function (r) { return { no: r[0], cek: r[1], a: r[2], b: r[3], selisih: r[4], ok: /HIJAU/.test(r[5]) }; });
}

// ---------------------------------------------------------------- logika murni

function validasiPeriode_(periode, format) {
  const s = String(periode == null ? '' : periode).trim();
  const p = s === 'Tahunan' ? 'Tahunan' : Number(s);
  if (p !== 'Tahunan' && !(p >= 1 && p <= 12 && p === Math.floor(p))) throw new Error('Periode harus Tahunan atau bulan 1-12.');
  const f = String(format || '').trim();
  if (f !== 'Bulan Ini' && f !== 'Dua Kolom') throw new Error('Format harus "Bulan Ini" atau "Dua Kolom".');
  return { periode: p, format: f };
}

/**
 * Kolom yang tampil (nomor kolom -> true/false).
 * Tahunan: kolom "bulan ini" sama dengan akumulasi -> sembunyikan C; neraca tanpa kolom akhir bulan lalu (E); CALK tampil.
 * Bulanan "Bulan Ini": akumulasi (D) disembunyikan. CALK hanya untuk laporan tahunan.
 */
function kolomTampil_(p) {
  const tahunan = p.periode === 'Tahunan';
  return {
    arus: { 3: !tahunan, 4: tahunan || p.format === 'Dua Kolom' },
    neraca: { 5: !tahunan },
    calk: tahunan
  };
}

function adaIsi_(r) {
  return r.some(function (v) { return String(v).trim() !== ''; });
}

if (typeof module !== 'undefined') {
  module.exports = { validasiPeriode_: validasiPeriode_, kolomTampil_: kolomTampil_, adaIsi_: adaIsi_ };
}
