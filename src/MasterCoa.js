/**
 * Master COA (tab MASTER_COA di MASTER_ADMIN): semua user aktif boleh melihat, hanya Super Admin yang menambah/mengubah/
 * menonaktifkan. Tidak ada hapus: kode bisa sudah dipakai di transaksi klien. Perubahan hanya berlaku untuk klien yang
 * dibuat sesudahnya (isiCoaDariMaster_ di ProvisionKlien.js); COA klien yang sudah ada tidak ikut berubah.
 * Kolom: Kode, Nama_Akun, Kategori, Saldo_Normal, Jenis_Usaha_Relevan, Status.
 */
var JENIS_USAHA_COA = ['DAGANG', 'JASA', 'MANUFAKTUR', 'SEMUA'];

/** Staff hanya menerima akun aktif. */
function daftarCoa(sesi) {
  const u = wajibAktif_(sesi);
  const sa = u.role === 'Super Admin';
  const coa = barisKeCoa_(masterCoaSheet_(masterAdmin_()).getDataRange().getValues().slice(1));
  return { superAdmin: sa, coa: sa ? coa : coa.filter(function (c) { return c.aktif; }) };
}

/** Tambah (data.baris kosong) atau ubah satu akun, termasuk aktif/nonaktif. Mengembalikan daftar terbaru. */
function simpanCoa(sesi, data) {
  const oleh = wajibRole(sesi, 'Super Admin');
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
  if (dobel) throw new Error('Kode ' + kode + ' sudah ada di Master COA.');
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

if (typeof module !== 'undefined') module.exports = { barisKeCoa_: barisKeCoa_, validasiCoa_: validasiCoa_ };
