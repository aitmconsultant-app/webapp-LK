/**
 * Tahap 1.10 - Alat uji menyeluruh (bukan fitur produksi).
 * isiDataUji(): jalankan sekali dari editor Apps Script untuk mengisi klien "PT Dummy Dagang" yang masih kosong
 * dengan dataset 1 tahun (src/DataUjiData.js, dibuat oleh uji-tahunan/buat_dataset_dagang.py).
 * Yang ditulis hanya input (seperti hasil input WebApp): saldo awal, akun baru, barang, aset, KAS/BANK/JM, register.
 * Jurnal AUTO tidak ditulis: jalankan Proses Bulan & Penyesuaian Jan-Des dari WebApp, lalu cocokkan dengan PANDUAN.
 */
function isiDataUji() {
  const email = wajibPemilik();
  const D = DATA_UJI;
  const r = klienRows_().filter(function (x) {
    return String(x[1]).trim() === D.klien && String(x[7]).toLowerCase() === 'aktif';
  })[0];
  if (!r) throw new Error('Buat dulu klien "' + D.klien + '" (Dagang, tahun ' + D.tahun + ') dari halaman Klien di WebApp.');
  const ss = SpreadsheetApp.openById(String(r[5]));
  if (tahunBuku_(ss) !== D.tahun) throw new Error('Tahun buku klien harus ' + D.tahun + '.');
  Object.keys(D.tab).forEach(function (n) {
    if (bacaIsi_(ss.getSheetByName(n)).length) throw new Error('Tab ' + n + ' sudah berisi data. Dataset uji hanya untuk klien yang masih kosong.');
  });
  const tz = ss.getSpreadsheetTimeZone();
  const tgl = function (s) { return s ? Utilities.parseDate(s, tz, 'yyyy-MM-dd') : ''; };
  const teks = function (v) { return typeof v === 'string' ? teksAman_(v) : v; };

  // COA: akun baru di baris kosong setelah akun terakhir, lalu saldo awal (kolom F).
  const coa = ss.getSheetByName('COA');
  let isi = coa.getDataRange().getValues();
  const kode = isi.map(function (x) { return String(x[0]).trim(); });
  D.akunBaru.forEach(function (a) {
    if (kode.indexOf(a[0]) !== -1) return;
    coa.getRange(kode.length + 1, 1, 1, 9).setValues([[teksAman_(a[0]), a[1], a[2], a[3], a[4], 0, 0, 'Aktif', a[5]]]);
    kode.push(a[0]);
  });
  Object.keys(D.saldoAwal).forEach(function (k) { coa.getRange(kode.indexOf(k) + 1, 6).setValue(D.saldoAwal[k]); });

  // MASTER_BARANG (kolom F Nilai_Awal = rumus template) dan ASET_TETAP kolom A-J (K dst rumus).
  const brg = sheetBarang_(ss);
  D.barang.forEach(function (b, i) {
    brg.getRange(i + 2, 1, 1, 5).setValues([[teksAman_(b[0]), b[1], b[2], b[3], b[4]]]);
    brg.getRange(i + 2, 7, 1, 2).setValues([[b[5], 'Aktif']]);
  });
  ss.getSheetByName('ASET_TETAP').getRange(2, 1, D.aset.length, 10).setValues(D.aset.map(function (a) {
    return a.map(function (v, c) { return c === 6 ? tgl(v) : teks(v); });
  }));

  // Input: kolom tanggal (B, dan P Tgl_Bukpot di Register Jual) jadi tanggal; kolom rumus dilewati tulisBaris_.
  Object.keys(D.tab).forEach(function (n) {
    const rows = D.tab[n];
    if (!rows.length) return;
    const kolTgl = n === 'REGISTER_JUAL' ? [1, 15] : [1];
    tulisBaris_(ss.getSheetByName(n), 2, rows.map(function (row) {
      return row.map(function (v, c) { return kolTgl.indexOf(c) !== -1 ? tgl(v) : v === null ? null : teks(v); });
    }), LAYOUT[n].rumus);
  });
  catatLog_(ss, email, 'isi data uji', 'SEMUA', '', '', 'Dataset uji ' + D.tahun, 'Tahap 1.10');
  SpreadsheetApp.flush();
  const jumlah = {};
  Object.keys(D.tab).forEach(function (n) { jumlah[n] = D.tab[n].length; });
  Logger.log('Selesai. Baris ditulis: ' + JSON.stringify(jumlah) + '. Lanjutkan Proses Bulan Jan-Des di WebApp.');
  return jumlah;
}
