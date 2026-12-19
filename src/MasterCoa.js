/**
 * Master COA (tab MASTER_COA di MASTER_ADMIN): semua user aktif boleh melihat; Super Admin dan Staff yang diberi izin
 * (USERS Edit_Master_COA, diatur Super Admin per Staff, tercatat di _LOG) yang menambah/mengubah/menonaktifkan. Tidak ada hapus: kode bisa sudah dipakai di transaksi klien. Perubahan hanya berlaku untuk klien yang
 * dibuat sesudahnya (isiCoaDariMaster_ di ProvisionKlien.js); COA klien yang sudah ada tidak ikut berubah.
 * Kolom: Kode, Nama_Akun, Kategori, Saldo_Normal, Jenis_Usaha_Relevan, Status.
 * COA klien: Super Admin selalu boleh menambah akun; Staff hanya saat dibuka Super Admin (CONFIG STAFF_TAMBAH_COA_KLIEN = Ya)
 * dan hanya untuk klien yang ia pegang. Kategori + sub-kelompok wajib yang sudah ada di COA klien (dipakai rumus laporan).
 */
var KUNCI_STAFF_COA = 'STAFF_TAMBAH_COA_KLIEN';
var JENIS_USAHA_COA = ['DAGANG', 'JASA', 'MANUFAKTUR', 'SEMUA'];

/** User tanpa izin edit hanya menerima akun aktif. Super Admin juga menerima daftar izin edit per Staff. */
function daftarCoa(sesi) {
  const u = wajibAktif_(sesi);
  const sa = u.role === 'Super Admin', edit = bolehEditCoa_(u);
  const ma = masterAdmin_();
  const coa = barisKeCoa_(masterCoaSheet_(ma).getDataRange().getValues().slice(1));
  const hasil = { superAdmin: sa, bolehEdit: edit, staffBolehTambah: aksesStaffCoa_(ma), coa: edit ? coa : coa.filter(function (c) { return c.aktif; }) };
  if (sa) {
    const tz = Session.getScriptTimeZone();
    hasil.izin = usersSheet_(ma).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return cariUser_([[], r], String(r[0])); })
      .filter(function (x) { return x.role === 'Staff' && x.status === 'Aktif'; })
      .map(function (x) { return { email: x.email, nama: x.nama, boleh: x.editCoa,
        diubah: x.editCoaDiubah instanceof Date ? Utilities.formatDate(x.editCoaDiubah, tz, 'dd/MM/yyyy HH.mm') : '' }; });
  }
  return hasil;
}

/** Super Admin memberi (boleh = true) atau mencabut izin edit Master COA satu Staff. Tercatat di _LOG. */
function aturIzinEditCoa(sesi, emailStaff, boleh) {
  const oleh = wajibRole(sesi, 'Super Admin');
  ubahUser_(oleh, emailStaff, 'aturIzinEditCoa', function (sh, u) {
    if (u.role !== 'Staff') throw new Error('Izin edit Master COA hanya untuk Staff. Super Admin sudah otomatis boleh.');
    sh.getRange(u.baris, 13, 1, 2).setValues([[!!boleh, new Date()]]);
    return { lama: { editCoa: u.editCoa }, baru: { editCoa: !!boleh }, alasan: boleh ? 'Izin edit Master COA diberikan' : 'Izin edit Master COA dicabut' };
  });
  return daftarCoa(sesi);
}

/** Tambah (data.baris kosong) atau ubah satu akun, termasuk aktif/nonaktif. Mengembalikan daftar terbaru. */
function simpanCoa(sesi, data) {
  const oleh = wajibEditCoa_(sesi).email;
  data = data || {};
  const ma = masterAdmin_();
  const sh = masterCoaSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    const baris = Number(data.baris) || 0;
    // Baris dicek ulang terhadap kode lama: kalau sheet diubah orang lain sejak dimuat, jangan menimpa akun yang salah.
    if (baris && (baris > rows.length || String(rows[baris - 1][0]).trim() !== String(data.kodeLama || '').trim())) {
      throw new Error('Data COA sudah berubah sejak dimuat. Klik Muat ulang lalu ulangi.');
    }
    const nilai = validasiCoa_(data, rows, baris);
    if (baris) sh.getRange(baris, 1, 1, 6).setValues([nilai]);
    else sh.getRange(rows.length + 1, 1, 1, 6).setValues([nilai]);
    const lama = baris ? rows[baris - 1].slice(0, 6).join(' | ') : '';
    ma.getSheetByName('_LOG').appendRow([new Date(), oleh, baris ? 'ubahCoa' : 'tambahCoa', String(nilai[0]).replace(/^'/, ''),
      lama, nilai.join(' | ').replace(/^'/, ''), 'MASTER_COA']);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return daftarCoa(sesi);
}

// ---------------------------------------------------------------- upload massal

var COA_MASSAL_MAKS = 500;

/** File upload { nama, base64 } (.xlsx lewat Drive, file sementara dibuang, atau .csv) -> baris tab bernama tabNama (atau tab pertama). Dipakai upload massal COA & Barang. */
function bacaBarisFile_(file, tabNama) {
  file = file || {};
  const nama = String(file.nama || ''), bytes = Utilities.base64Decode(String(file.base64 || ''));
  if (!bytes.length) throw new Error('File kosong. Pilih ulang file.');
  if (bytes.length > IMPORT_MAKS_BYTE) throw new Error('Ukuran file melebihi 10 MB.');
  let rows;
  if (/\.csv$/i.test(nama)) {
    const teks = Utilities.newBlob(bytes).getDataAsString(), baris1 = teks.split(/\r?\n/)[0];
    rows = Utilities.parseCsv(teks, baris1.indexOf(';') !== -1 && baris1.indexOf(',') === -1 ? ';' : ','); // Excel lokal Indonesia memakai ;
  } else if (/\.xlsx$/i.test(nama)) {
    const induk = DriveApp.getFileById(masterAdmin_().getId()).getParents();
    if (!induk.hasNext()) throw new Error('Folder MASTER_ADMIN tidak ditemukan.');
    const tabs = bacaXlsx_(bytes, induk.next().getId(), Session.getScriptTimeZone());
    rows = tabs[tabNama] || tabs[Object.keys(tabs)[0]];
  } else throw new Error('Hanya file Excel .xlsx atau .csv yang diterima.');
  return rows || [];
}

/** Upload massal tahap 1: file .xlsx (dikonversi lewat Drive, file sementara dibuang) atau .csv -> baris untuk Periksa Input COA. Belum menyimpan. */
function bacaImportCoa(sesi, file) {
  wajibEditCoa_(sesi);
  const rows = bacaBarisFile_(file, 'COA');
  return barisImportCoa_(rows);
}

/** Upload massal tahap 2: simpan baris yang dicentang. Semua atau tidak sama sekali; tercatat satu baris di _LOG. */
function simpanCoaMassal(sesi, list) {
  const u = wajibEditCoa_(sesi);
  const ma = masterAdmin_(), sh = masterCoaSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    const nilai = validasiCoaMassal_(Array.isArray(list) ? list : [], rows);
    sh.getRange(rows.length + 1, 1, nilai.length, 6).setValues(nilai);
    ma.getSheetByName('_LOG').appendRow([new Date(), u.email, 'tambahCoaMassal', nilai.length + ' akun', '',
      nilai.map(function (v) { return String(v[0]).replace(/^'/, ''); }).join(', ').slice(0, 40000), 'MASTER_COA']);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return daftarCoa(sesi);
}

/** Unduh format upload massal (.xlsx): tab PETUNJUK + tab COA berisi judul kolom. File sementara dibuang, tidak disimpan di Drive. */
function formatCoa(sesi) {
  wajibEditCoa_(sesi);
  const temp = SpreadsheetApp.create('_TEMP_Format_Upload_COA');
  try {
    temp.getSheets()[0].setName('PETUNJUK').getRange(1, 1, 5, 1).setValues([
      ['Petunjuk upload massal Master COA'],
      ['1. Isi tab COA mulai baris 2. Judul kolom (baris 1) jangan diubah.'],
      ['2. Kode: angka (boleh titik/strip). Saldo normal: D atau K. Jenis usaha: DAGANG, JASA, MANUFAKTUR, atau SEMUA (boleh beberapa, pisahkan koma).'],
      ['3. Kode yang sudah ada di Master COA ditandai merah saat diperiksa dan tidak disimpan.'],
      ['4. Setelah Import, data tampil di Periksa Input COA dan BELUM tersimpan sampai klik Simpan yang dicentang.']]);
    temp.insertSheet('COA').getRange(1, 1, 1, 5).setValues([['Kode', 'Deskripsi', 'Kategori', 'Saldo normal', 'Jenis usaha']])
      .setFontWeight('bold').setBackground('#D9E2F3');
    SpreadsheetApp.flush();
    const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + temp.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Format gagal dibuat (kode ' + res.getResponseCode() + '). Coba lagi.');
    return { nama: 'Format_Upload_COA.xlsx', isi: Utilities.base64Encode(res.getBlob().getBytes()),
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  } finally {
    DriveApp.getFileById(temp.getId()).setTrashed(true);
  }
}

function wajibEditCoa_(sesi) {
  const u = wajibAktif_(sesi);
  if (!bolehEditCoa_(u)) throw new Error('Akses ditolak: Anda belum diberi izin edit Master COA. Minta Super Admin di halaman Master COA.');
  return u;
}

function aksesStaffCoa_(ma) {
  return ma.getSheetByName('CONFIG').getDataRange().getValues().some(function (r) {
    return String(r[0]).trim() === KUNCI_STAFF_COA && String(r[1]).trim() === 'Ya';
  });
}

/** Super Admin membuka (buka = true) atau menutup akses Staff menambah akun di COA klien. */
function aturAksesStaffCoa(sesi, buka) {
  const oleh = wajibRole(sesi, 'Super Admin');
  const ma = masterAdmin_(), sh = ma.getSheetByName('CONFIG'), nilai = buka ? 'Ya' : 'Tidak';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    let i = rows.length - 1;
    while (i >= 0 && String(rows[i][0]).trim() !== KUNCI_STAFF_COA) i--;
    if (i >= 0) sh.getRange(i + 1, 2).setValue(nilai);
    else sh.appendRow([KUNCI_STAFF_COA, nilai, 'Ya = Staff boleh menambah akun di COA klien yang ia pegang (diatur dari halaman Master COA)']);
    ma.getSheetByName('_LOG').appendRow([new Date(), oleh, 'aturAksesStaffCoa', KUNCI_STAFF_COA, i >= 0 ? rows[i][1] : '', nilai,
      buka ? 'Akses Staff tambah COA klien dibuka' : 'Akses Staff tambah COA klien ditutup']);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return daftarCoa(sesi);
}

/** Pilihan kelompok (kategori + sub-kelompok) yang sudah ada di COA klien, untuk form tambah akun. */
function coaKlien(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const isi = sheetCoaKlien_(bukaKlien_(idKlien)).getDataRange().getValues();
  return { kelompok: kelompokCoa_(isi), jumlah: barisTerakhirCoa_(isi) - 1 };
}

function tambahAkunKlien(sesi, idKlien, data) {
  const u = wajibAktif_(sesi);
  if (!bolehKlien_(u, idKlien)) throw new Error('Akses ditolak: Anda tidak diizinkan membuka klien ini.');
  const ma = masterAdmin_();
  if (u.role !== 'Super Admin' && !aksesStaffCoa_(ma)) {
    throw new Error('Akses tambah akun COA sedang ditutup. Minta Super Admin membukanya di halaman Master COA.');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const sh = sheetCoaKlien_(bukaKlien_(idKlien)), isi = sh.getDataRange().getValues();
    const nilai = validasiAkunKlien_(data || {}, isi);
    const baris = barisTerakhirCoa_(isi) + 1;
    if (baris > 200) throw new Error('Tab COA penuh: maksimal 199 akun (batas rumus template).');
    sh.getRange(baris, 1, 1, 9).setValues([nilai]);
    ma.getSheetByName('_LOG').appendRow([new Date(), u.email, 'tambahAkunKlien', String(nilai[0]).replace(/^'/, ''), '',
      nilai.slice(0, 5).join(' | ').replace(/^'/, ''), String(idKlien)]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return coaKlien(sesi, idKlien);
}

function sheetCoaKlien_(ss) {
  const sh = ss.getSheetByName('COA');
  if (!sh) throw new Error('Tab COA tidak ditemukan di spreadsheet klien.');
  return sh;
}

/** Nomor baris sheet terakhir yang berisi kode (1 = hanya header). */
function barisTerakhirCoa_(isi) {
  return isi.reduce(function (n, r, i) { return i > 0 && String(r[0]).trim() ? i + 1 : n; }, 1);
}

function kelompokCoa_(isi) {
  const ada = {};
  return isi.slice(1).filter(function (r) { return String(r[0]).trim() && String(r[2]).trim(); }).map(function (r) {
    return { kategori: String(r[2]).trim(), sub: String(r[3]).trim() };
  }).filter(function (k) { const id = k.kategori + '|' + k.sub; return !ada[id] && (ada[id] = true); });
}

/** Isian form -> 9 kolom COA klien (Kode, Nama, Kategori, Sub_Kelompok, Saldo_Normal, Saldo_Awal, Saldo_Tahun_Lalu, Status, Keterangan). */
function validasiAkunKlien_(data, isi) {
  const v = validasiCoa_(Object.assign({}, data, { jenis: ['SEMUA'] }), isi, 0); // kode, nama, kategori, saldo normal, kode dobel
  const sub = String(data.sub || '').trim();
  if (!kelompokCoa_(isi).some(function (k) { return k.kategori === v[2] && k.sub === sub; })) {
    throw new Error('Pilih kelompok yang sudah ada di COA klien (kategori & sub-kelompok dipakai rumus laporan).');
  }
  return [v[0], v[1], v[2], sub, v[3], 0, 0, 'Aktif', 'Ditambah dari WebApp'];
}

function masterCoaSheet_(ma) {
  const sh = ma.getSheetByName('MASTER_COA');
  if (!sh) throw new Error('Tab MASTER_COA tidak ditemukan di MASTER_ADMIN. Jalankan setupAwal().');
  return sh;
}

/** Baris sheet (tanpa header) -> objek untuk browser. baris = nomor baris di sheet. */
function barisKeCoa_(rows) {
  return rows.map(function (r, i) {
    const status = String(r[5]).trim().toLowerCase();
    return { baris: i + 2, kode: String(r[0]).trim().replace(/^'/, ''), nama: String(r[1]).trim(), kategori: String(r[2]).trim(),
      saldoNormal: String(r[3]).trim().toUpperCase(),
      jenis: String(r[4]).toUpperCase().split(/[,;\/\s]+/).filter(Boolean),
      aktif: status === '' || status === 'aktif' };
  }).filter(function (c) { return c.kode; });
}

/** Isian form -> nilai 6 kolom MASTER_COA. rows = isi sheet termasuk header; baris = baris yang diubah (0 = baru). */
function validasiCoa_(data, rows, baris) {
  const kode = String(data.kode || '').trim();
  if (!/^[0-9][0-9.\-]{0,19}$/.test(kode)) throw new Error('Kode wajib diisi: angka (boleh titik/strip), maksimal 20 karakter.');
  const dobel = rows.some(function (r, i) { return i > 0 && i + 1 !== baris && String(r[0]).trim().replace(/^'/, '') === kode; });
  if (dobel) throw new Error('Kode ' + kode + ' sudah ada di COA.');
  const nama = String(data.nama || '').trim().replace(/\s+/g, ' ');
  if (!nama || nama.length > 100) throw new Error('Deskripsi wajib diisi, maksimal 100 karakter.');
  const kategori = String(data.kategori || '').trim().replace(/\s+/g, ' ');
  if (!kategori || kategori.length > 60) throw new Error('Kategori wajib diisi, maksimal 60 karakter.');
  const saldo = String(data.saldoNormal || '').trim().toUpperCase();
  if (saldo !== 'D' && saldo !== 'K') throw new Error('Saldo normal harus D (Debit) atau K (Kredit).');
  let jenis = (Array.isArray(data.jenis) ? data.jenis : []).map(function (j) { return String(j).trim().toUpperCase(); });
  if (!jenis.length) throw new Error('Pilih minimal satu jenis usaha.');
  jenis.forEach(function (j) { if (JENIS_USAHA_COA.indexOf(j) === -1) throw new Error('Jenis usaha tidak dikenal: ' + j); });
  if (jenis.indexOf('SEMUA') !== -1) jenis = ['SEMUA'];
  const status = data.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
  return ["'" + kode, nama, kategori, saldo, jenis.join(', '), status];
}

/** Baris file upload (baris 1 = judul, nama kolom bebas huruf/spasi) -> akun; no = nomor baris di file. */
function barisImportCoa_(rows) {
  const kunci = function (x) { return String(x == null ? '' : x).toLowerCase().replace(/[^a-z0-9]/g, ''); };
  const judul = (rows[0] || []).map(kunci);
  const kolom = function (nama) { return nama.map(function (n) { return judul.indexOf(n); }).filter(function (i) { return i !== -1; }).concat(-1)[0]; };
  const c = { kode: kolom(['kode', 'kodeakun']), nama: kolom(['deskripsi', 'namaakun', 'nama']), kategori: kolom(['kategori']),
    saldo: kolom(['saldonormal', 'saldo']), jenis: kolom(['jenisusaha', 'jenisusaharelevan', 'jenis']) };
  if (c.kode === -1 || c.nama === -1) throw new Error('Kolom Kode dan Deskripsi tidak ditemukan di baris pertama file. Pakai Unduh format.');
  const sel = function (r, i) { return i === -1 || r[i] == null ? '' : String(r[i]).trim(); };
  const hasil = [];
  rows.slice(1).forEach(function (r, i) {
    if (!r.some(function (x) { return String(x == null ? '' : x).trim(); })) return;
    hasil.push({ no: i + 2, kode: sel(r, c.kode).replace(/^'/, ''), nama: sel(r, c.nama), kategori: sel(r, c.kategori),
      saldoNormal: sel(r, c.saldo).charAt(0).toUpperCase(), jenis: sel(r, c.jenis).toUpperCase().split(/[,;\/\s]+/).filter(Boolean) });
  });
  if (!hasil.length) throw new Error('File tidak ada baris akun di bawah judul kolom.');
  return hasil;
}

/** Daftar akun -> nilai 6 kolom. Kode kembar dengan Master COA atau sesama daftar ditolak; satu salah = tidak ada yang disimpan. */
function validasiCoaMassal_(list, rows) {
  if (!list.length) throw new Error('Tidak ada akun yang dicentang untuk disimpan.');
  if (list.length > COA_MASSAL_MAKS) throw new Error('Sekali simpan maksimal ' + COA_MASSAL_MAKS + ' akun. Pecah filenya.');
  const semua = rows.slice(), hasil = [], salah = [];
  list.forEach(function (d, i) {
    try {
      const v = validasiCoa_(Object.assign({}, d, { status: 'Aktif' }), semua, 0);
      hasil.push(v); semua.push(v);
    } catch (e) {
      salah.push('Baris ' + (d.no || i + 1) + ' (' + String(d.kode || '').trim() + '): ' + e.message);
    }
  });
  if (salah.length) throw new Error(salah.length + ' baris belum benar, belum ada yang disimpan. ' + salah.slice(0, 10).join(' ') + (salah.length > 10 ? ' …' : ''));
  return hasil;
}

if (typeof module !== 'undefined') module.exports = { barisImportCoa_: barisImportCoa_, validasiCoaMassal_: validasiCoaMassal_, barisKeCoa_: barisKeCoa_, validasiCoa_: validasiCoa_, validasiAkunKlien_: validasiAkunKlien_,
  kelompokCoa_: kelompokCoa_, barisTerakhirCoa_: barisTerakhirCoa_ };
