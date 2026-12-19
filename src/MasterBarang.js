/**
 * Master Barang (Pengaturan): tab MASTER_BARANG (DAGANG) / MASTER_ITEM (MANUFAKTUR, + Jenis_Item) di spreadsheet klien.
 * Super Admin: semua klien; Staff: hanya klien yang dipegang (wajibAkses). Klien JASA tidak punya persediaan.
 * Barang tidak dihapus, hanya dinonaktifkan (riwayat stok tetap). Kode tidak bisa diganti karena dipakai rumus register.
 * Kolom F Nilai_Awal = rumus template, tidak pernah ditulis. Qty & harga awal terkunci bila Januari Locked.
 * Barang baru dari Register Beli/Jual sudah otomatis masuk lewat tulisBarang_ (Transaksi.js).
 */
var JENIS_ITEM = ['Bahan baku', 'Barang jadi'];

function daftarBarang(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const info = infoBarang_(ss);
  return { jenis: info.jenis, manufaktur: info.manufaktur, janKunci: info.janKunci, maks: BARANG_MAX_ROW - 1,
    barang: barisKeBarang_(isiBarang_(info.sh)) };
}

/** Tambah (data.baris kosong) atau ubah satu barang, termasuk aktif/nonaktif. Mengembalikan daftar terbaru. */
function simpanBarang(sesi, idKlien, data) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const info = infoBarang_(ss);
  data = data || {};
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    const isi = isiBarang_(info.sh);
    const baris = Number(data.baris) || 0;
    const v = validasiBarang_(data, isi, baris, info);
    const tujuan = baris || kosongPertama_(isi);
    // A-E, lalu G-H (+ I MANUFAKTUR): F Nilai_Awal rumus template dilewati.
    info.sh.getRange(tujuan, 1, 1, 5).setValues([[teksAman_(v.kode), teksAman_(v.nama), teksAman_(v.satuan), v.qty, v.harga]]);
    info.sh.getRange(tujuan, 7, 1, 2).setValues([[v.hargaJual, v.status]]);
    if (info.manufaktur) info.sh.getRange(tujuan, 9).setValue(v.jenisItem);
    const lama = baris ? isi[baris - 1].slice(0, 9).join(' | ') : '';
    catatLog_(ss, email, baris ? 'ubahBarang' : 'tambahBarang', info.sh.getName(), tujuan, lama,
      [v.kode, v.nama, v.satuan, v.qty, v.harga, '', v.hargaJual, v.status, v.jenisItem].join(' | '),
      baris ? 'Master Barang diubah dari web' : 'Barang baru dari Master Barang');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return daftarBarang(sesi, idKlien);
}

/** Upload massal tahap 1: .xlsx/.csv -> baris untuk Periksa Input. Belum menyimpan. */
function bacaImportBarang(sesi, idKlien, file) {
  wajibAkses(sesi, idKlien);
  infoBarang_(bukaKlien_(idKlien)); // klien JASA ditolak dengan pesan yang jelas
  return barisImportBarang_(bacaBarisFile_(file, 'BARANG'));
}

/** Upload massal tahap 2: simpan baris yang dicentang. Semua atau tidak sama sekali; satu baris _LOG. Mengembalikan daftar terbaru. */
function simpanBarangMassal(sesi, idKlien, list) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const info = infoBarang_(ss);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    const hasil = validasiBarangMassal_(Array.isArray(list) ? list : [], isiBarang_(info.sh), info);
    // shortcut: satu setValues per baris (maks. 499 barang), cukup untuk upload sesekali; gabung per blok bila terasa lambat.
    hasil.forEach(function (h) {
      const v = h.v;
      info.sh.getRange(h.baris, 1, 1, 5).setValues([[teksAman_(v.kode), teksAman_(v.nama), teksAman_(v.satuan), v.qty, v.harga]]);
      info.sh.getRange(h.baris, 7, 1, 2).setValues([[v.hargaJual, v.status]]);
      if (info.manufaktur) info.sh.getRange(h.baris, 9).setValue(v.jenisItem);
    });
    catatLog_(ss, email, 'tambahBarangMassal', info.sh.getName(), hasil[0].baris, '',
      hasil.map(function (h) { return h.v.kode; }).join(', ').slice(0, 40000), hasil.length + ' barang dari upload massal Master Barang');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return daftarBarang(sesi, idKlien);
}

/** Unduh format upload massal (.xlsx): tab PETUNJUK + tab BARANG berisi judul kolom. File sementara dibuang. */
function formatBarang(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const info = infoBarang_(bukaKlien_(idKlien));
  const temp = SpreadsheetApp.create('_TEMP_Format_Upload_Barang');
  try {
    temp.getSheets()[0].setName('PETUNJUK').getRange(1, 1, 5, 1).setValues([
      ['Petunjuk upload massal Master Barang'],
      ['1. Isi tab BARANG mulai baris 2. Judul kolom (baris 1) jangan diubah.'],
      ['2. Kode, Nama, Satuan wajib. Qty awal, Harga awal, Harga jual standar boleh kosong. Kode tidak bisa diubah setelah disimpan.'],
      [info.manufaktur ? '3. Jenis item wajib: Bahan baku atau Barang jadi.' : '3. Kolom Jenis item tidak dipakai untuk klien DAGANG (boleh dikosongkan).'],
      ['4. Kode yang sudah ada ditandai merah saat diperiksa dan tidak disimpan. Data BELUM tersimpan sampai klik Simpan yang dicentang.']]);
    temp.insertSheet('BARANG').getRange(1, 1, 1, 7).setValues([['Kode', 'Nama barang', 'Satuan', 'Jenis item', 'Qty awal', 'Harga awal', 'Harga jual standar']])
      .setFontWeight('bold').setBackground('#D9E2F3');
    SpreadsheetApp.flush();
    const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + temp.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Format gagal dibuat (kode ' + res.getResponseCode() + '). Coba lagi.');
    return { nama: 'Format_Upload_Barang.xlsx', isi: Utilities.base64Encode(res.getBlob().getBytes()),
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  } finally {
    DriveApp.getFileById(temp.getId()).setTrashed(true);
  }
}

/** Baris 1..BARANG_MAX_ROW kolom A-I (sheet DAGANG bisa hanya 8 kolom). */
function isiBarang_(sh) {
  return sh.getRange(1, 1, Math.min(BARANG_MAX_ROW, sh.getMaxRows()), Math.min(9, sh.getMaxColumns())).getValues();
}

function infoBarang_(ss) {
  const jenis = String(ss.getSheetByName('PROFIL').getRange('B10').getValue()).toUpperCase();
  const sh = sheetBarang_(ss);
  if (!sh) throw new Error('Klien ' + (jenis || 'ini') + ' tidak punya persediaan barang (tidak ada tab MASTER_BARANG/MASTER_ITEM).');
  return { jenis: jenis, sh: sh, manufaktur: sh.getName() === 'MASTER_ITEM', janKunci: statusPeriode_(bacaConfig_(ss), 1) === 'Locked' };
}

// ---------------------------------------------------------------- logika murni (diuji di tests/masterBarang.test.js)

/** Isi tab (baris 1 = header) -> barang untuk browser. baris = nomor baris sheet. */
function barisKeBarang_(isi) {
  const n = function (x) { return typeof x === 'number' ? x : (String(x).trim() === '' ? '' : Number(x)); };
  const hasil = [];
  isi.forEach(function (r, i) {
    if (i === 0 || !String(r[0]).trim()) return;
    hasil.push({ baris: i + 1, kode: String(r[0]).trim(), nama: String(r[1]).trim(), satuan: String(r[2]).trim(), qty: n(r[3]) || 0,
      harga: n(r[4]) || 0, nilai: n(r[5]) || 0, hargaJual: n(r[6]), aktif: String(r[7]).trim().toLowerCase() !== 'nonaktif',
      jenisItem: String(r[8] || '').trim() });
  });
  return hasil;
}

/** Baris sheet kosong pertama (2..BARANG_MAX_ROW). */
function kosongPertama_(isi) {
  for (let i = 1; i < BARANG_MAX_ROW; i++) if (!isi[i] || !String(isi[i][0]).trim()) return i + 1;
  throw new Error('Master Barang penuh: maksimal ' + (BARANG_MAX_ROW - 1) + ' barang per klien (batas template). Nonaktifkan tidak mengosongkan baris.');
}

/** Isian form -> nilai yang ditulis. opsi: { manufaktur, janKunci }. baris = baris yang diubah (0 = baru). */
function validasiBarang_(data, isi, baris, opsi) {
  opsi = opsi || {};
  const kode = String(data.kode || '').trim();
  const lama = baris ? isi[baris - 1] : null;
  if (baris && (!lama || String(lama[0]).trim() !== String(data.kodeLama || '').trim())) {
    throw new Error('Data barang sudah berubah sejak dimuat. Klik Muat ulang lalu ulangi.');
  }
  if (lama && kode !== String(lama[0]).trim()) throw new Error('Kode barang tidak bisa diubah karena sudah dipakai di register. Buat barang baru bila perlu.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-\/]{0,29}$/.test(kode)) throw new Error('Kode barang wajib: huruf/angka (boleh . _ - /), maksimal 30 karakter.');
  if (!baris && isi.some(function (r, i) { return i > 0 && String(r[0]).trim().toLowerCase() === kode.toLowerCase(); })) {
    throw new Error('Kode barang ' + kode + ' sudah ada.');
  }
  const nama = String(data.nama || '').trim().replace(/\s+/g, ' ');
  if (!nama || nama.length > 100) throw new Error('Nama barang wajib diisi, maksimal 100 karakter.');
  const satuan = String(data.satuan || '').trim();
  if (!satuan || satuan.length > 20) throw new Error('Satuan wajib diisi, maksimal 20 karakter.');
  const angka = function (v, label, boleKosong) {
    if (String(v == null ? '' : v).trim() === '') { if (boleKosong) return ''; return 0; }
    const x = Number(v);
    if (!isFinite(x) || x < 0) throw new Error(label + ' harus angka 0 atau lebih.');
    return Math.round(x * 100) / 100;
  };
  const qty = angka(data.qty, 'Qty awal'), harga = angka(data.harga, 'Harga awal'), hargaJual = angka(data.hargaJual, 'Harga jual standar', true);
  const ubahAwal = lama ? qty !== (Number(lama[3]) || 0) || harga !== (Number(lama[4]) || 0) : !!(qty || harga); // barang baru boleh 0
  if (opsi.janKunci && ubahAwal) {
    throw new Error('Januari sudah Locked: Qty awal dan Harga awal terkunci. Minta Super Admin Buka Kembali dulu bila perlu diubah.');
  }
  const jenisItem = opsi.manufaktur ? String(data.jenisItem || '').trim() : '';
  if (opsi.manufaktur && JENIS_ITEM.indexOf(jenisItem) === -1) throw new Error('Jenis item wajib dipilih: Bahan baku atau Barang jadi.');
  if (!baris) kosongPertama_(isi);
  return { kode: kode, nama: nama, satuan: satuan, qty: qty, harga: harga, hargaJual: hargaJual,
    status: data.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif', jenisItem: jenisItem };
}

/** Judul kolom bebas huruf/spasi -> barang; no = nomor baris di file. Angka kosong dibiarkan ''. */
function barisImportBarang_(rows) {
  const kunci = function (x) { return String(x == null ? '' : x).toLowerCase().replace(/[^a-z0-9]/g, ''); };
  const judul = (rows[0] || []).map(kunci);
  const kolom = function (nama) { return nama.map(function (n) { return judul.indexOf(n); }).filter(function (i) { return i !== -1; }).concat(-1)[0]; };
  const c = { kode: kolom(['kode', 'kodebarang']), nama: kolom(['namabarang', 'nama']), satuan: kolom(['satuan']), jenis: kolom(['jenisitem', 'jenis']),
    qty: kolom(['qtyawal', 'qty']), harga: kolom(['hargaawal', 'harga']), jual: kolom(['hargajualstandar', 'hargajual']) };
  if (c.kode === -1 || c.nama === -1 || c.satuan === -1) throw new Error('Kolom Kode, Nama dan Satuan tidak ditemukan di baris pertama file. Pakai Unduh format.');
  const sel = function (r, i) { return i === -1 || r[i] == null ? '' : String(r[i]).trim(); };
  const angka = function (r, i) { return i === -1 || r[i] == null || String(r[i]).trim() === '' ? '' : (typeof r[i] === 'number' ? r[i] : String(r[i]).trim()); };
  const hasil = [];
  rows.slice(1).forEach(function (r, i) {
    if (!r.some(function (x) { return String(x == null ? '' : x).trim(); })) return;
    hasil.push({ no: i + 2, kode: sel(r, c.kode), nama: sel(r, c.nama), satuan: sel(r, c.satuan), jenisItem: sel(r, c.jenis),
      qty: angka(r, c.qty), harga: angka(r, c.harga), hargaJual: angka(r, c.jual) });
  });
  if (!hasil.length) throw new Error('File tidak ada baris barang di bawah judul kolom.');
  return hasil;
}

/** Daftar barang baru -> [{ baris, v }]. Memakai aturan yang sama dengan form; satu salah = tidak ada yang disimpan. */
function validasiBarangMassal_(list, isi, opsi) {
  if (!list.length) throw new Error('Tidak ada barang yang dicentang untuk disimpan.');
  const semua = isi.map(function (r) { return r.slice(); }), hasil = [], salah = [];
  list.forEach(function (d, i) {
    try {
      const v = validasiBarang_(Object.assign({}, d, { status: 'Aktif' }), semua, 0, opsi);
      const baris = kosongPertama_(semua);
      semua[baris - 1] = [v.kode, v.nama, v.satuan, v.qty, v.harga, '', v.hargaJual, v.status, v.jenisItem];
      hasil.push({ baris: baris, v: v });
    } catch (e) {
      salah.push('Baris ' + (d.no || i + 1) + ' (' + String(d.kode || '').trim() + '): ' + e.message);
    }
  });
  if (salah.length) throw new Error(salah.length + ' baris belum benar, belum ada yang disimpan. ' + salah.slice(0, 10).join(' ') + (salah.length > 10 ? ' …' : ''));
  return hasil;
}

if (typeof module !== 'undefined') module.exports = { barisKeBarang_: barisKeBarang_, validasiBarang_: validasiBarang_, barisImportBarang_: barisImportBarang_,
  validasiBarangMassal_: validasiBarangMassal_ };
