/**
 * Penyesuaian › Tax Plan: 1 Mulai (simpan angka "sebelum") → 2 Edit data asli lewat Input Transaksi / Data Dasar
 * (versi lama Batal + log seperti biasa) → 3 Proses ulang bulan berubah → 4 Bandingkan → 5 Simpan.
 * - Catatan tax plan disimpan di _CONFIG klien (kunci TAXPLAN, JSON); perubahan sejak Mulai dibaca dari _LOG.
 * - Angka dibaca dari LABA_RUGI (kolom D, periode Tahunan) dan REKON_FISKAL (kolom C) lewat bacaTahunan_ (Laporan.js).
 * - Simpan: angka "sesudah" disimpan dan bulan Draft/Preview dijadikan Final (bukan Locked, supaya Koreksi Fiskal
 *   yang menulis jurnal lalu mengunci bulan masih bisa dijalankan). Setelah Simpan, Mulai ulang hanya Super Admin.
 * - Target Tax Plan belum aktif (menunggu format tax plan baku).
 */
var KUNCI_TAXPLAN = 'TAXPLAN';
// [tab, kolom 0-based, awalan label kolom B, nama tampil]
var ANGKA_TAXPLAN = [
  ['LABA_RUGI', 3, ['PENJUALAN BERSIH', 'PENDAPATAN JASA BERSIH'], 'Penjualan / pendapatan bersih'],
  ['LABA_RUGI', 3, ['Beban Pokok Penjualan', 'TOTAL BEBAN LANGSUNG JASA'], 'HPP / beban langsung'],
  ['LABA_RUGI', 3, ['LABA KOTOR'], 'Laba kotor'],
  ['LABA_RUGI', 3, ['JUMLAH BEBAN USAHA'], 'Beban usaha'],
  ['LABA_RUGI', 3, ['LABA SEBELUM PAJAK'], 'Laba sebelum pajak'],
  ['REKON_FISKAL', 2, ['PPh Badan Terutang'], 'PPh terutang'],
  ['REKON_FISKAL', 2, ['Angsuran PPh Pasal 25'], 'Angsuran PPh 25 / bulan']
];
var LOG_BUKAN_TAXPLAN = ['proses bulan', 'penyesuaian', 'status periode', 'taxPlanMulai', 'taxPlanSimpan']; // + semua aksi 'export ...'

function muatTaxPlan(sesi, idKlien) {
  const u = wajibAktif_(sesi);
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien), tz = ss.getSpreadsheetTimeZone();
  const tp = bacaTaxPlan_(ss);
  const bulan = statusBulan(sesi, idKlien).bulan;
  let perubahan = [];
  if (tp && tp.mulai) {
    const log = ss.getSheetByName('_LOG');
    perubahan = logTaxPlan_(log ? log.getDataRange().getValues() : [], tp.mulai.logBaris).slice(-300).map(function (r) {
      return { waktu: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'dd/MM HH.mm') : String(r[0]), oleh: namaUser_(String(r[1])),
        aksi: String(r[2]), data: String(r[3]), baris: String(r[4]), lama: String(r[5]).slice(0, 300), baru: String(r[6]).slice(0, 300), alasan: String(r[7] || '') };
    });
  }
  if (tp && tp.mulai) tp.mulai.oleh = namaUser_(tp.mulai.oleh); // hanya untuk tampilan; yang tersimpan tetap email
  if (tp && tp.simpan) tp.simpan.oleh = namaUser_(tp.simpan.oleh);
  return { tahun: tahunBuku_(ss), superAdmin: u.role === 'Super Admin', nama: ANGKA_TAXPLAN.map(function (a) { return a[3]; }),
    plan: tp, perubahan: perubahan, belumSiap: bulanBelumSiap_(bulan),
    bulan: bulan.map(function (b) { return { bulan: b.bulan, nama: b.nama, periode: b.periode }; }) };
}

/** Simpan angka "sebelum". Setelah Simpan, hanya Super Admin yang boleh Mulai ulang (menimpa, tercatat di log). */
function mulaiTaxPlan(sesi, idKlien) {
  const u = wajibAktif_(sesi);
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const lama = bacaTaxPlan_(ss);
  if (lama && lama.simpan && u.role !== 'Super Admin') throw new Error('Tax plan tahun ini sudah disimpan. Hanya Super Admin yang bisa memulai ulang.');
  const sebelum = bacaTahunan_(idKlien, ss, function () { return angkaTaxPlan_(isiTabTaxPlan_(ss)); });
  denganKunci_(function () {
    const log = ss.getSheetByName('_LOG');
    const tp = { mulai: { waktu: new Date().toISOString(), oleh: email, sebelum: sebelum, logBaris: log.getLastRow() + 1 }, simpan: null };
    catatLog_(ss, email, 'taxPlanMulai', '_CONFIG', KUNCI_TAXPLAN, lama ? JSON.stringify(lama) : '', JSON.stringify(sebelum), 'Mulai penyesuaian tax plan');
    simpanConfig_(ss, KUNCI_TAXPLAN, JSON.stringify(tp), 'Tax plan: angka sebelum & sesudah (jangan diubah manual)');
  });
  return muatTaxPlan(sesi, idKlien);
}

/** Angka sebelum (saat Mulai) vs sesudah (sekarang, memakai hasil Proses terakhir). */
function bandingTaxPlan(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien), tp = bacaTaxPlan_(ss);
  if (!tp || !tp.mulai) throw new Error('Klik Mulai Penyesuaian dulu.');
  const sesudah = tp.simpan ? tp.simpan.sesudah : bacaTahunan_(idKlien, ss, function () { return angkaTaxPlan_(isiTabTaxPlan_(ss)); });
  return ANGKA_TAXPLAN.map(function (a, i) { return { nama: a[3], sebelum: tp.mulai.sebelum[i], sesudah: sesudah[i] }; });
}

/** Simpan: wajib semua bulan sudah diproses dengan data terbaru; bulan Draft/Preview dijadikan Final. */
function simpanTaxPlan(sesi, idKlien) {
  const u = wajibAktif_(sesi);
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien), tp = bacaTaxPlan_(ss);
  if (!tp || !tp.mulai) throw new Error('Klik Mulai Penyesuaian dulu.');
  if (tp.simpan) throw new Error('Tax plan ini sudah disimpan.');
  const belum = bulanBelumSiap_(statusBulan(sesi, idKlien).bulan);
  if (belum.length) throw new Error('Proses ulang dulu bulan: ' + belum.join(', ') + '.');
  const sesudah = bacaTahunan_(idKlien, ss, function () { return angkaTaxPlan_(isiTabTaxPlan_(ss)); });
  denganKunci_(function () {
    const cfg = bacaConfig_(ss);
    for (let m = 1; m <= 12; m++) {
      const st = statusPeriode_(cfg, m);
      if (st === 'Draft' || st === 'Preview') gantiStatus_(ss, email, m, 'Final', '', u.role === 'Super Admin');
    }
    tp.simpan = { waktu: new Date().toISOString(), oleh: email, sesudah: sesudah };
    catatLog_(ss, email, 'taxPlanSimpan', '_CONFIG', KUNCI_TAXPLAN, JSON.stringify(tp.mulai.sebelum), JSON.stringify(sesudah), 'Tax plan disimpan');
    simpanConfig_(ss, KUNCI_TAXPLAN, JSON.stringify(tp), 'Tax plan: angka sebelum & sesudah (jangan diubah manual)');
  });
  return muatTaxPlan(sesi, idKlien);
}

// ---------------------------------------------------------------- akses spreadsheet

function bacaTaxPlan_(ss) {
  const c = bacaConfig_(ss)[KUNCI_TAXPLAN];
  if (!c || !String(c.nilai).trim()) return null;
  try { return JSON.parse(String(c.nilai)); } catch (e) { return null; }
}

function isiTabTaxPlan_(ss) {
  const isi = {};
  ANGKA_TAXPLAN.forEach(function (a) {
    if (!(a[0] in isi)) { const sh = ss.getSheetByName(a[0]); isi[a[0]] = sh ? sh.getDataRange().getValues() : []; }
  });
  return isi;
}

/** Email -> nama user (USERS), untuk kolom "Oleh". */
function namaUser_(email) {
  const cache = CacheService.getScriptCache(), k = 'namaUser:' + email.toLowerCase(), ada = cache.get(k);
  if (ada) return ada;
  const u = cariUser_(usersSheet_(masterAdmin_()).getDataRange().getValues(), email);
  const nama = u && u.nama ? u.nama : email;
  cache.put(k, nama, CACHE_DETIK);
  return nama;
}

// ---------------------------------------------------------------- logika murni (diuji di tests/taxPlan.test.js)

/** isi = { LABA_RUGI: getValues, REKON_FISKAL: getValues } -> angka urut ANGKA_TAXPLAN (null = baris tidak ada). */
function angkaTaxPlan_(isi) {
  return ANGKA_TAXPLAN.map(function (a) { return ambilAngka_(isi[a[0]] || [], a[2], a[1]); });
}

/** Nama bulan (bukan Locked) yang belum diproses atau berubah setelah diproses. */
function bulanBelumSiap_(bulan) {
  return bulan.filter(function (b) {
    return b.periode !== 'Locked' && [b.proses.status, b.penyesuaian.status].some(function (s) { return s !== 'Sudah diproses'; });
  }).map(function (b) { return b.nama; });
}

/** Baris _LOG sesudah baris Mulai (logBaris = nomor baris sheet catatan Mulai), tanpa export & catatan tax plan. */
function logTaxPlan_(rows, logBaris) {
  return rows.slice(logBaris).filter(function (r) {
    const a = String(r[2] || '').trim();
    return a && a.indexOf('export') !== 0 && LOG_BUKAN_TAXPLAN.indexOf(a) === -1;
  });
}

if (typeof module !== 'undefined') module.exports = { angkaTaxPlan_: angkaTaxPlan_, bulanBelumSiap_: bulanBelumSiap_, logTaxPlan_: logTaxPlan_, ANGKA_TAXPLAN: ANGKA_TAXPLAN };
