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
  const u = wajibAktif_(sesi), oleh = u.email;
  if (!bolehEditCoa_(u)) throw new Error('Akses ditolak: Anda belum diberi izin edit Master COA. Minta Super Admin di halaman Master COA.');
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

if (typeof module !== 'undefined') module.exports = { barisKeCoa_: barisKeCoa_, validasiCoa_: validasiCoa_, validasiAkunKlien_: validasiAkunKlien_,
  kelompokCoa_: kelompokCoa_, barisTerakhirCoa_: barisTerakhirCoa_ };
