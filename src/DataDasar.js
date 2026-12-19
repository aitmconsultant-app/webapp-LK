/**
 * Input › Data Dasar: Saldo Awal (tab COA kolom F), Aset Tetap (tab ASET_TETAP kolom A-J), Jadwal Penyesuaian (tab PENYESUAIAN).
 * - Akses: wajibAkses (Staff hanya klien yang dipegang). Semua perubahan tercatat di _LOG klien (nilai lama -> baru).
 * - Kolom rumus template tidak pernah ditulis: ASET_TETAP K-Q, COA selain F.
 * - Bulan Locked: Saldo Awal terkunci bila Januari Locked. Aset/jadwal ditolak bila mengubah jurnal penyesuaian bulan Locked
 *   (dibandingkan lewat jurnalPenyesuaian_ yang sama dengan Proses). Bulan yang sudah diproses otomatis jadi
 *   "Ada perubahan setelah diproses" karena sidik hasilnya berubah (Proses.js).
 * - Aset tidak punya kolom status di template, jadi tidak ada nonaktif/hapus aset di sini (pelepasan aset = urusan jurnal).
 */
var ASET_MAX_ROW = 200; // template: baris 2..200, total di 201 (template/build_all_templates.py)

function dataDasar(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien), cfg = bacaConfig_(ss);
  const coa = sheetCoaKlien_(ss).getDataRange().getValues();
  return {
    tahun: tahunBuku_(ss),
    periode: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return statusPeriode_(cfg, m); }),
    janKunci: statusPeriode_(cfg, 1) === 'Locked',
    akun: coa.slice(1).filter(function (r) { return String(r[0]).trim() && String(r[7]).trim().toLowerCase() !== 'nonaktif'; })
      .map(function (r) { return { kode: String(r[0]).trim(), nama: String(r[1]).trim() }; }),
    saldo: coa.slice(1).map(function (r, i) {
      return { baris: i + 2, kode: String(r[0]).trim(), nama: String(r[1]).trim(), kategori: String(r[2]).trim(),
        saldoNormal: String(r[4]).trim().toUpperCase(), saldoAwal: Number(r[5]) || 0 };
    }).filter(function (a) { return a.kode; }),
    aset: barisKeAset_(isiAset_(ss)),
    jadwal: barisKeJadwal_(isiJadwal_(ss)),
    kelompokAset: ['Tanah', 'Bangunan', 'Kendaraan', 'Inventaris Kantor', 'Mesin & Peralatan']
  };
}

/** Tambah (data.baris kosong) atau ubah satu aset (kolom A-J). Edit wajib alasan. */
function simpanAset(sesi, idKlien, data) {
  const email = wajibAkses(sesi, idKlien);
  data = data || {};
  const ss = bukaKlien_(idKlien);
  denganKunci_(function () {
    const sh = ss.getSheetByName('ASET_TETAP');
    if (!sh) throw new Error('Tab ASET_TETAP tidak ditemukan di spreadsheet klien.');
    const isi = isiAset_(ss), semua = barisKeAset_(isi), tahun = tahunBuku_(ss);
    const baris = Number(data.baris) || 0;
    const lama = baris ? semua.filter(function (a) { return a.baris === baris; })[0] : null;
    if (baris && (!lama || lama.nama !== String(data.namaLama || ''))) throw new Error('Data aset sudah berubah sejak dimuat. Klik Muat ulang lalu ulangi.');
    const alasan = String(data.alasan || '').trim();
    if (baris && !alasan) throw new Error('Alasan perubahan wajib diisi.');
    const v = validasiAset_(data, { tahun: tahun, akun: kodeCoaKlien_(ss) });
    const baru = Object.assign({ baris: baris || 0 }, v);
    wajibTerbuka_(bacaConfig_(ss), bulanBerubah_(tahun, lama ? [lama] : [], [baru], [], []));
    const tujuan = baris || asetKosong_(isi);
    const no = baris ? (isi[baris - 1][0] || tujuan - 1) : tujuan - 1;
    sh.getRange(tujuan, 1, 1, 10).setValues([[no, teksAman_(v.kelompok), teksAman_(v.kode), teksAman_(v.akum), teksAman_(v.beban), teksAman_(v.nama),
      tanggalDari_(v.tgl), v.tarif, v.harga, v.akumAwal]]);
    catatLog_(ss, email, baris ? 'ubahAset' : 'tambahAset', 'ASET_TETAP', tujuan, lama ? ringkasAset_(lama) : '', ringkasAset_(v),
      alasan || 'Aset baru dari Data Dasar');
  });
  return dataDasar(sesi, idKlien);
}

/** Tambah atau ubah satu baris jadwal penyesuaian (termasuk Aktif/Nonaktif). Edit wajib alasan. */
function simpanJadwal(sesi, idKlien, data) {
  const email = wajibAkses(sesi, idKlien);
  data = data || {};
  const ss = bukaKlien_(idKlien);
  denganKunci_(function () {
    const sh = pastikanPenyesuaian_(ss), isi = isiJadwal_(ss), semua = barisKeJadwal_(isi), tahun = tahunBuku_(ss);
    const baris = Number(data.baris) || 0;
    const lama = baris ? semua.filter(function (j) { return j.baris === baris; })[0] : null;
    if (baris && (!lama || lama.uraian !== String(data.uraianLama || ''))) throw new Error('Data jadwal sudah berubah sejak dimuat. Klik Muat ulang lalu ulangi.');
    const alasan = String(data.alasan || '').trim();
    if (baris && !alasan) throw new Error('Alasan perubahan wajib diisi.');
    const v = validasiJadwal_(data, { tahun: tahun, akun: kodeCoaKlien_(ss) });
    wajibTerbuka_(bacaConfig_(ss), bulanBerubah_(tahun, [], [], lama ? [lama] : [], [Object.assign({ baris: baris }, v)]));
    const tujuan = baris || Math.max(2, isi.length + 1);
    sh.getRange(tujuan, 1, 1, HEADER_PENYESUAIAN.length).setValues([[teksAman_(v.jenis), teksAman_(v.uraian), teksAman_(v.debet), teksAman_(v.kredit),
      tanggalDari_(v.mulai), v.jumlahBulan, v.nilai, v.status]]);
    catatLog_(ss, email, baris ? 'ubahJadwalPenyesuaian' : 'tambahJadwalPenyesuaian', 'PENYESUAIAN', tujuan, lama ? ringkasJadwal_(lama) : '',
      ringkasJadwal_(v), alasan || 'Jadwal baru dari Data Dasar');
  });
  return dataDasar(sesi, idKlien);
}

/** list = [{kode, saldo}] seluruh tabel; hanya yang berubah ditulis ke COA kolom F. Ditolak bila Januari Locked. */
function simpanSaldoAwal(sesi, idKlien, list) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  denganKunci_(function () {
    if (statusPeriode_(bacaConfig_(ss), 1) === 'Locked') throw new Error('Januari sudah Locked: Saldo Awal tidak bisa diubah. Minta Super Admin Buka Kembali dulu.');
    const sh = sheetCoaKlien_(ss);
    const ubah = validasiSaldoAwal_(Array.isArray(list) ? list : [], sh.getDataRange().getValues());
    if (!ubah.length) throw new Error('Tidak ada saldo awal yang berubah.');
    ubah.forEach(function (u) {
      sh.getRange(u.baris, 6).setValue(u.baru);
      catatLog_(ss, email, 'ubahSaldoAwal', 'COA', u.baris, u.kode + ' ' + u.lama, u.kode + ' ' + u.baru, 'Saldo awal dari Data Dasar');
    });
  });
  return dataDasar(sesi, idKlien);
}

// ---------------------------------------------------------------- Import Excel (aset, jadwal, saldo awal)

/** Tahap 1: file .xlsx/.csv -> baris untuk Periksa Input. jenis = 'aset' | 'jadwal' | 'saldo'. Belum menyimpan. */
function bacaImportDasar(sesi, idKlien, jenis, file) {
  wajibAkses(sesi, idKlien);
  const tab = { aset: 'ASET_TETAP', jadwal: 'PENYESUAIAN', saldo: 'SALDO_AWAL' }[jenis];
  if (!tab) throw new Error('Jenis import tidak dikenal.');
  const rows = bacaBarisFile_(file, tab);
  return jenis === 'aset' ? barisImportAset_(rows) : jenis === 'jadwal' ? barisImportJadwal_(rows) : barisImportSaldo_(rows);
}

/** Tahap 2 (aset): simpan baris yang dicentang. Semua atau tidak sama sekali; bulan Locked ditolak seperti simpanAset. */
function simpanAsetMassal(sesi, idKlien, list) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  denganKunci_(function () {
    const sh = ss.getSheetByName('ASET_TETAP');
    if (!sh) throw new Error('Tab ASET_TETAP tidak ditemukan di spreadsheet klien.');
    const isi = isiAset_(ss), tahun = tahunBuku_(ss);
    const hasil = validasiAsetMassal_(Array.isArray(list) ? list : [], isi, { tahun: tahun, akun: kodeCoaKlien_(ss) });
    wajibTerbuka_(bacaConfig_(ss), bulanBerubah_(tahun, [], hasil.map(function (h) { return h.v; }), [], []));
    hasil.forEach(function (h) {
      const v = h.v;
      sh.getRange(h.baris, 1, 1, 10).setValues([[h.baris - 1, teksAman_(v.kelompok), teksAman_(v.kode), teksAman_(v.akum), teksAman_(v.beban), teksAman_(v.nama),
        tanggalDari_(v.tgl), v.tarif, v.harga, v.akumAwal]]);
    });
    catatLog_(ss, email, 'tambahAsetMassal', 'ASET_TETAP', hasil[0].baris, '', hasil.map(function (h) { return ringkasAset_(h.v); }).join(' ; ').slice(0, 40000),
      hasil.length + ' aset dari import Excel di Data Dasar');
  });
  return dataDasar(sesi, idKlien);
}

/** Tahap 2 (jadwal penyesuaian), sama seperti simpanAsetMassal. */
function simpanJadwalMassal(sesi, idKlien, list) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  denganKunci_(function () {
    const sh = pastikanPenyesuaian_(ss), isi = isiJadwal_(ss), tahun = tahunBuku_(ss);
    const hasil = validasiJadwalMassal_(Array.isArray(list) ? list : [], isi, { tahun: tahun, akun: kodeCoaKlien_(ss) });
    wajibTerbuka_(bacaConfig_(ss), bulanBerubah_(tahun, [], [], [], hasil.map(function (h) { return h.v; })));
    hasil.forEach(function (h) {
      const v = h.v;
      sh.getRange(h.baris, 1, 1, HEADER_PENYESUAIAN.length).setValues([[teksAman_(v.jenis), teksAman_(v.uraian), teksAman_(v.debet), teksAman_(v.kredit),
        tanggalDari_(v.mulai), v.jumlahBulan, v.nilai, v.status]]);
    });
    catatLog_(ss, email, 'tambahJadwalMassal', 'PENYESUAIAN', hasil[0].baris, '', hasil.map(function (h) { return ringkasJadwal_(h.v); }).join(' ; ').slice(0, 40000),
      hasil.length + ' jadwal dari import Excel di Data Dasar');
  });
  return dataDasar(sesi, idKlien);
}

/** Unduh format import (.xlsx): tab PETUNJUK + tab ASET_TETAP / PENYESUAIAN / SALDO_AWAL berisi judul kolom. File sementara dibuang. */
function formatDataDasar(sesi, idKlien, jenis) {
  wajibAkses(sesi, idKlien);
  const f = {
    aset: ['ASET_TETAP', ['Kode aset', 'Nama aset', 'Kelompok', 'Tgl perolehan', 'Harga perolehan', 'Tarif per tahun (%)', 'Akum. awal', 'Akun akumulasi', 'Akun beban'],
      'Tgl perolehan: tanggal Excel atau dd/mm/yyyy, tidak setelah tahun buku. Tarif diisi persen (25 = 25%). Akun diisi kode COA klien. Kode aset boleh kosong.'],
    jadwal: ['PENYESUAIAN', ['Jenis', 'Uraian', 'Akun debet', 'Akun kredit', 'Bulan mulai', 'Jumlah bulan', 'Nilai total'],
      'Bulan mulai: yyyy-mm (mis. 2026-03). Jumlah bulan 1-360. Akun diisi kode COA klien. Jenis mis. Amortisasi atau Akrual.'],
    saldo: ['SALDO_AWAL', ['Kode', 'Saldo awal'], 'Hanya kode akun yang sudah ada di COA klien. Saldo awal yang diisi menggantikan angka di tabel Saldo Awal (belum tersimpan sampai klik Simpan saldo awal).']
  }[jenis];
  if (!f) throw new Error('Jenis format tidak dikenal.');
  const temp = SpreadsheetApp.create('_TEMP_Format_Data_Dasar');
  try {
    temp.getSheets()[0].setName('PETUNJUK').getRange(1, 1, 3, 1).setValues([['Petunjuk import Data Dasar: ' + jenis],
      ['Isi tab ' + f[0] + ' mulai baris 2. Judul kolom (baris 1) jangan diubah. ' + f[2]],
      ['Data belum tersimpan sebelum diperiksa di halaman dan klik Simpan yang dicentang.']]);
    temp.insertSheet(f[0]).getRange(1, 1, 1, f[1].length).setValues([f[1]]).setFontWeight('bold').setBackground('#D9E2F3');
    SpreadsheetApp.flush();
    const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + temp.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Format gagal dibuat (kode ' + res.getResponseCode() + '). Coba lagi.');
    return { nama: 'Format_Import_' + f[0] + '.xlsx', isi: Utilities.base64Encode(res.getBlob().getBytes()),
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  } finally {
    DriveApp.getFileById(temp.getId()).setTrashed(true);
  }
}

// ---------------------------------------------------------------- akses spreadsheet

/** Jalankan penulisan di bawah script lock, lalu flush. */
function denganKunci_(kerja) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    kerja();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function isiAset_(ss) {
  const sh = ss.getSheetByName('ASET_TETAP');
  return sh ? sh.getRange(1, 1, Math.min(ASET_MAX_ROW, sh.getMaxRows()), 10).getValues() : [[]];
}

function isiJadwal_(ss) {
  const sh = pastikanPenyesuaian_(ss);
  return sh.getRange(1, 1, Math.max(1, sh.getLastRow()), HEADER_PENYESUAIAN.length).getValues();
}

function kodeCoaKlien_(ss) {
  return new Set(sheetCoaKlien_(ss).getDataRange().getValues().slice(1)
    .filter(function (r) { return String(r[7]).trim().toLowerCase() !== 'nonaktif'; })
    .map(function (r) { return String(r[0]).trim(); }).filter(Boolean));
}

function asetKosong_(isi) {
  for (let i = 1; i < ASET_MAX_ROW; i++) if (!isi[i] || !String(isi[i][5]).trim()) return i + 1;
  throw new Error('Daftar aset tetap penuh: maksimal ' + (ASET_MAX_ROW - 1) + ' aset per klien (batas template).');
}

function tanggalDari_(ymd) {
  const t = ymd.split('-').map(Number);
  return new Date(t[0], t[1] - 1, t[2]);
}

// ---------------------------------------------------------------- logika murni (diuji di tests/dataDasar.test.js)

function ymd_(v) {
  if (v instanceof Date) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
  return String(v == null ? '' : v).trim().slice(0, 10);
}

/** Isi ASET_TETAP A-J (baris 1 header) -> aset; baris tanpa Nama_Aset dilewati. */
function barisKeAset_(isi) {
  const hasil = [], s = function (x) { return String(x == null ? '' : x).trim().replace(/^'/, ''); };
  isi.forEach(function (r, i) {
    if (i === 0 || !s(r[5])) return;
    hasil.push({ baris: i + 1, no: r[0], kelompok: s(r[1]), kode: s(r[2]), akum: s(r[3]), beban: s(r[4]), nama: s(r[5]), tgl: ymd_(r[6]),
      tarif: Number(r[7]) || 0, harga: Number(r[8]) || 0, akumAwal: Number(r[9]) || 0 });
  });
  return hasil;
}

function angkaWajib_(v, label, min) {
  const n = String(v == null ? '' : v).trim() === '' ? 0 : Number(String(v).replace(/\s/g, ''));
  if (!isFinite(n) || n < min) throw new Error(label + ' harus angka' + (min === 0 ? ' 0 atau lebih.' : '.'));
  return n;
}

function tanggalValid_(s) {
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!t) return false;
  const d = new Date(+t[1], +t[2] - 1, +t[3]);
  return d.getFullYear() === +t[1] && d.getMonth() === +t[2] - 1 && d.getDate() === +t[3];
}

function akunWajib_(kode, label, akun) {
  kode = String(kode == null ? '' : kode).trim().split(' ')[0];
  if (!kode) throw new Error(label + ' wajib diisi.');
  if (!akun.has(kode)) throw new Error(label + ' ' + kode + ' tidak ada di COA klien.');
  return kode;
}

/** Isian form aset -> nilai A-J. opsi: { tahun, akun: Set kode COA klien }. Tarif diisi persen (25 = 25%). */
function validasiAset_(data, opsi) {
  const teks = function (v, maks, label, wajib) {
    const s = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
    if (wajib && !s) throw new Error(label + ' wajib diisi.');
    if (s.length > maks) throw new Error(label + ' maksimal ' + maks + ' karakter.');
    return s;
  };
  const nama = teks(data.nama, 100, 'Nama aset', true), kelompok = teks(data.kelompok, 40, 'Kelompok aset', true), kode = teks(data.kode, 20, 'Kode aset', false);
  const tgl = String(data.tgl || '').trim();
  if (!tanggalValid_(tgl)) throw new Error('Tgl perolehan wajib tanggal yang benar.');
  if (+tgl.slice(0, 4) > opsi.tahun) throw new Error('Tgl perolehan tidak boleh setelah tahun buku ' + opsi.tahun + '.');
  const tarif = angkaWajib_(data.tarifPersen, 'Tarif penyusutan', 0) / 100;
  if (!(tarif > 0 && tarif <= 1)) throw new Error('Tarif penyusutan harus lebih dari 0% dan paling besar 100%.');
  const harga = angkaWajib_(data.harga, 'Harga perolehan', 0);
  if (!(harga > 0)) throw new Error('Harga perolehan harus lebih dari 0.');
  const akumAwal = angkaWajib_(data.akumAwal, 'Akumulasi penyusutan awal', 0);
  if (akumAwal > harga) throw new Error('Akumulasi penyusutan awal tidak boleh lebih dari harga perolehan.');
  return { kelompok: kelompok, kode: kode, akum: akunWajib_(data.akum, 'Akun akumulasi', opsi.akun),
    beban: akunWajib_(data.beban, 'Akun beban penyusutan', opsi.akun), nama: nama, tgl: tgl,
    tarif: Math.round(tarif * 1e6) / 1e6, harga: harga, akumAwal: akumAwal };
}

/** Isi PENYESUAIAN (baris 1 header) -> jadwal; baris tanpa Uraian dan Akun_Debet dilewati (sama dengan Proses). */
function barisKeJadwal_(isi) {
  const hasil = [], s = function (x) { return String(x == null ? '' : x).trim().replace(/^'/, ''); };
  isi.forEach(function (r, i) {
    if (i === 0 || !(s(r[1]) || s(r[2]))) return;
    hasil.push({ baris: i + 1, jenis: s(r[0]), uraian: s(r[1]), debet: s(r[2]).split(' ')[0], kredit: s(r[3]).split(' ')[0], mulai: ymd_(r[4]),
      jumlahBulan: Number(r[5]) || 0, nilai: Number(r[6]) || 0, status: s(r[7]) || 'Aktif' });
  });
  return hasil;
}

/** Isian form jadwal -> nilai A-H. mulai diisi 'yyyy-mm' (atau tanggal), disimpan tanggal 1. */
function validasiJadwal_(data, opsi) {
  const jenis = String(data.jenis || '').trim().replace(/\s+/g, ' ');
  if (!jenis || jenis.length > 30) throw new Error('Jenis wajib diisi (mis. Amortisasi / Akrual), maksimal 30 karakter.');
  const uraian = String(data.uraian || '').trim().replace(/\s+/g, ' ');
  if (!uraian || uraian.length > 100) throw new Error('Uraian wajib diisi, maksimal 100 karakter.');
  const debet = akunWajib_(data.debet, 'Akun debet', opsi.akun), kredit = akunWajib_(data.kredit, 'Akun kredit', opsi.akun);
  if (debet === kredit) throw new Error('Akun debet dan akun kredit tidak boleh sama.');
  const mulai = String(data.mulai || '').trim().slice(0, 7) + '-01';
  if (!tanggalValid_(mulai)) throw new Error('Bulan mulai wajib diisi.');
  if (+mulai.slice(0, 4) > opsi.tahun) throw new Error('Bulan mulai tidak boleh setelah tahun buku ' + opsi.tahun + '.');
  const jumlahBulan = Number(data.jumlahBulan);
  if (!(jumlahBulan >= 1 && jumlahBulan <= 360 && jumlahBulan === Math.floor(jumlahBulan))) throw new Error('Jumlah bulan harus bilangan bulat 1-360.');
  const nilai = angkaWajib_(data.nilai, 'Nilai total', 0);
  if (!(nilai > 0)) throw new Error('Nilai total harus lebih dari 0.');
  return { jenis: jenis, uraian: uraian, debet: debet, kredit: kredit, mulai: mulai, jumlahBulan: jumlahBulan, nilai: nilai,
    status: data.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif' };
}

/** Bulan (1-12) yang jurnal penyesuaiannya berbeda antara data lama dan baru (data yang tidak bisa dihitung dianggap berbeda). */
function bulanBerubah_(tahun, asetLama, asetBaru, jadwalLama, jadwalBaru) {
  const hitung = function (m, a, j) { try { return JSON.stringify(jurnalPenyesuaian_(m, tahun, a, j)); } catch (e) { return 'galat'; } };
  return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter(function (m) {
    return hitung(m, asetLama, jadwalLama) !== hitung(m, asetBaru, jadwalBaru);
  });
}

/** list = [{kode, saldo}] -> [{baris, kode, lama, baru}] untuk yang berubah saja. coaIsi = isi tab COA (baris 1 header). */
function validasiSaldoAwal_(list, coaIsi) {
  const posisi = {};
  coaIsi.forEach(function (r, i) { if (i > 0 && String(r[0]).trim()) posisi[String(r[0]).trim()] = i; });
  const hasil = [];
  list.forEach(function (x) {
    const kode = String(x.kode || '').trim(), i = posisi[kode];
    if (i === undefined) throw new Error('Akun ' + kode + ' tidak ada di COA klien. Klik Muat ulang.');
    const teks = String(x.saldo == null ? '' : x.saldo).replace(/\s/g, '');
    const baru = teks === '' ? 0 : Number(teks);
    if (!isFinite(baru)) throw new Error('Saldo awal ' + kode + ' harus angka.');
    const lama = Number(coaIsi[i][5]) || 0;
    if (baru !== lama) hasil.push({ baris: i + 1, kode: kode, lama: lama, baru: baru });
  });
  return hasil;
}

/** Pemetaan judul kolom bebas (huruf/spasi) -> indeks kolom. peta = { field: [nama alternatif] }; -1 bila tidak ada. */
function petaJudul_(rows, peta) {
  const kunci = function (x) { return String(x == null ? '' : x).toLowerCase().replace(/[^a-z0-9]/g, ''); };
  const judul = (rows[0] || []).map(kunci), c = {};
  Object.keys(peta).forEach(function (f) { c[f] = peta[f].map(function (n) { return judul.indexOf(n); }).filter(function (i) { return i !== -1; }).concat(-1)[0]; });
  return c;
}

function barisFile_(rows, c, bentuk) {
  const sel = function (r, f) { return c[f] === -1 || r[c[f]] == null ? '' : String(r[c[f]]).trim().replace(/^'/, ''); };
  const hasil = [];
  rows.slice(1).forEach(function (r, i) {
    if (!r.some(function (x) { return String(x == null ? '' : x).trim(); })) return;
    hasil.push(Object.assign({ no: i + 2 }, bentuk(function (f) { return sel(r, f); })));
  });
  if (!hasil.length) throw new Error('File tidak ada baris data di bawah judul kolom.');
  return hasil;
}

/** Angka dari sel (mendukung "Rp 1.500.000", "25%"); kosong = ''; teks bukan angka dibiarkan supaya validasi memberi pesan. */
function angkaDasar_(t) {
  const n = angkaImport_(String(t).replace('%', ''));
  return n;
}

function barisImportAset_(rows) {
  const c = petaJudul_(rows, { kode: ['kodeaset', 'kode'], nama: ['namaaset', 'nama'], kelompok: ['kelompok', 'kelompokaset'], tgl: ['tglperolehan', 'tanggalperolehan', 'tanggal', 'tgl'],
    harga: ['hargaperolehan', 'harga'], tarif: ['tarifpertahun', 'tarif', 'tarifpersen'], akumAwal: ['akumawal', 'akumulasiawal', 'akumpenyawal'],
    akum: ['akunakumulasi', 'akunakum', 'kodeakum'], beban: ['akunbeban', 'kodebeban'] });
  if (c.nama === -1 || c.tgl === -1 || c.harga === -1) throw new Error('Kolom Nama aset, Tgl perolehan dan Harga perolehan tidak ditemukan di baris pertama file. Pakai Unduh format.');
  return barisFile_(rows, c, function (v) {
    return { kode: v('kode'), nama: v('nama'), kelompok: v('kelompok'), tgl: tanggalImport_(v('tgl')), harga: angkaDasar_(v('harga')),
      tarifPersen: angkaDasar_(v('tarif')), akumAwal: angkaDasar_(v('akumAwal')), akum: v('akum'), beban: v('beban') };
  });
}

function barisImportJadwal_(rows) {
  const c = petaJudul_(rows, { jenis: ['jenis'], uraian: ['uraian'], debet: ['akundebet', 'debet'], kredit: ['akunkredit', 'kredit'], mulai: ['bulanmulai', 'mulai'],
    jumlahBulan: ['jumlahbulan', 'bulan'], nilai: ['nilaitotal', 'nilai'] });
  if (c.uraian === -1 || c.debet === -1 || c.kredit === -1) throw new Error('Kolom Uraian, Akun debet dan Akun kredit tidak ditemukan di baris pertama file. Pakai Unduh format.');
  return barisFile_(rows, c, function (v) {
    return { jenis: v('jenis'), uraian: v('uraian'), debet: v('debet'), kredit: v('kredit'), mulai: tanggalImport_(v('mulai')).slice(0, 7),
      jumlahBulan: angkaDasar_(v('jumlahBulan')), nilai: angkaDasar_(v('nilai')) };
  });
}

function barisImportSaldo_(rows) {
  const c = petaJudul_(rows, { kode: ['kode', 'kodeakun', 'akun'], saldo: ['saldoawal', 'saldo'] });
  if (c.kode === -1 || c.saldo === -1) throw new Error('Kolom Kode dan Saldo awal tidak ditemukan di baris pertama file. Pakai Unduh format.');
  return barisFile_(rows, c, function (v) { return { kode: v('kode'), saldo: angkaDasar_(v('saldo')) }; });
}

/** Daftar baru -> [{ baris, v }]. Aturan sama dengan form; kode aset kembar (sheet atau sesama daftar) ditolak; satu salah = tidak ada yang disimpan. */
function validasiMassal_(list, labelKosong, cek, baris) {
  if (!list.length) throw new Error('Tidak ada ' + labelKosong + ' yang dicentang untuk disimpan.');
  const hasil = [], salah = [];
  list.forEach(function (d, i) {
    try { const v = cek(d); hasil.push({ baris: baris(v), v: v }); } catch (e) {
      salah.push('Baris ' + (d.no || i + 1) + ' (' + String(d.nama || d.uraian || '').trim() + '): ' + e.message);
    }
  });
  if (salah.length) throw new Error(salah.length + ' baris belum benar, belum ada yang disimpan. ' + salah.slice(0, 10).join(' ') + (salah.length > 10 ? ' …' : ''));
  return hasil;
}

function validasiAsetMassal_(list, isi, opsi) {
  const sim = isi.map(function (r) { return r.slice(); }), kode = {};
  sim.forEach(function (r, i) { if (i > 0 && String(r[2]).trim()) kode[String(r[2]).trim().toLowerCase()] = true; });
  return validasiMassal_(list, 'aset', function (d) {
    const v = validasiAset_(d, opsi), k = v.kode.toLowerCase();
    if (k && kode[k]) throw new Error('Kode aset ' + v.kode + ' sudah ada.');
    if (k) kode[k] = true;
    return v;
  }, function (v) {
    const b = asetKosong_(sim);
    sim[b - 1] = [b - 1, v.kelompok, v.kode, v.akum, v.beban, v.nama, v.tgl, v.tarif, v.harga, v.akumAwal];
    return b;
  });
}

function validasiJadwalMassal_(list, isi, opsi) {
  let akhir = Math.max(1, isi.length);
  return validasiMassal_(list, 'jadwal', function (d) { return validasiJadwal_(d, opsi); }, function () { akhir = Math.max(2, akhir + 1); return akhir; });
}

function ringkasAset_(a) {
  return [a.kelompok, a.kode, a.akum, a.beban, a.nama, a.tgl, a.tarif, a.harga, a.akumAwal].join(' | ');
}

function ringkasJadwal_(j) {
  return [j.jenis, j.uraian, j.debet, j.kredit, j.mulai, j.jumlahBulan, j.nilai, j.status].join(' | ');
}

if (typeof module !== 'undefined') module.exports = { barisKeAset_: barisKeAset_, validasiAset_: validasiAset_, bulanBerubah_: bulanBerubah_,
  barisKeJadwal_: barisKeJadwal_, validasiJadwal_: validasiJadwal_, validasiSaldoAwal_: validasiSaldoAwal_,
  barisImportAset_: barisImportAset_, barisImportJadwal_: barisImportJadwal_, barisImportSaldo_: barisImportSaldo_, validasiAsetMassal_: validasiAsetMassal_,
  validasiJadwalMassal_: validasiJadwalMassal_ };
