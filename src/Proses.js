/**
 * Tahap 1.7 - Posting otomatis per bulan.
 * - KK_NRC sudah berumus SUMIFS ke KAS/BANK/JM di template; script ini hanya menulis jurnal otomatis ke JM.
 * - "Proses Bulan": Register Beli/Jual -> jurnal JM + MUTASI_STOK (rata-rata tertimbang per bulan) + jurnal HPP.
 * - "Buat jurnal penyesuaian bulan": penyusutan ASET_TETAP + jadwal di tab PENYESUAIAN (amortisasi & akrual).
 * Idempoten: baris otomatis bulan itu (No_Bukti AUTO-...) ditimpa di tempat, bukan ditambah.
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/proses.test.js.
 */
var STOK_MAX_ROW = 2000; // sama dengan template: rumus MUTASI_STOK terpasang s.d. baris ini
var NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
// shortcut: kode akun posting tetap (COA template); cara bayar "Bank" selalu ke 1111. Pindah ke _CONFIG bila klien butuh lain.
var AKUN = { kas: '1101', bank: '1111', piutang: '1130', utang: '3331', persediaan: '1151', ppnMasukan: '1152',
  pph22: '1147', penjualan: '5501', ppnKeluaran: '3394', hpp: '5511' };
var JENIS_AUTO = {
  PROSES: { awalan: 'AUTO-PROSES', sumber: 'PROSES', kunci: 'PROSES_BLN_' },
  PENYESUAIAN: { awalan: 'AUTO-ADJ', sumber: 'PENYESUAIAN', kunci: 'PENY_BLN_' }
};
var HEADER_PENYESUAIAN = ['Jenis', 'Uraian', 'Akun_Debet', 'Akun_Kredit', 'Bulan_Mulai', 'Jumlah_Bulan', 'Nilai_Total', 'Status'];

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function statusBulan(sesi, idKlien) {
  const u = wajibAktif_(sesi);
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const d = bacaDataProses_(ss);
  const cfg = bacaConfig_(ss);
  const bulan = [];
  for (let m = 1; m <= 12; m++) {
    bulan.push({
      bulan: m, nama: NAMA_BULAN[m - 1], periode: statusPeriode_(cfg, m),
      proses: statusSatu_(cfg, 'PROSES', m, function () { return hasilProses_(d, m); }),
      penyesuaian: statusSatu_(cfg, 'PENYESUAIAN', m, function () { return hasilPenyesuaian_(d, m); })
    });
  }
  return { jenis: d.jenis, metode: d.metode, tahun: d.tahun, bulan: bulan, superAdmin: u.role === 'Super Admin' };
}

function prosesBulan(sesi, idKlien, bulan) {
  return jalankan_(sesi, idKlien, bulan, 'PROSES');
}

function buatPenyesuaian(sesi, idKlien, bulan) {
  return jalankan_(sesi, idKlien, bulan, 'PENYESUAIAN');
}

// ---------------------------------------------------------------- akses spreadsheet

function jalankan_(sesi, idKlien, bulan, jenis) {
  const email = wajibAkses(sesi, idKlien);
  const m = Number(bulan);
  if (!(m >= 1 && m <= 12 && m === Math.floor(m))) throw new Error('Bulan tidak valid.');
  const ss = bukaKlien_(idKlien);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const d = bacaDataProses_(ss);
    const cfg = bacaConfig_(ss);
    wajibTerbuka_(cfg, [m]);
    // Bulan lalu harus sudah diproses DAN masih sesuai data: saldo awal stok bulan ini diambil dari hasil bulan lalu.
    if (jenis === 'PROSES' && m > 1 && statusSatu_(cfg, 'PROSES', m - 1, function () { return hasilProses_(d, m - 1); }).status !== 'Sudah diproses') {
      throw new Error('Proses (ulang) bulan ' + NAMA_BULAN[m - 2] + ' dulu: datanya belum diproses atau berubah sesudah diproses, ' +
        'padahal saldo awal stok ' + NAMA_BULAN[m - 1] + ' diambil dari saldo akhir bulan sebelumnya.');
    }
    const hasil = jenis === 'PROSES' ? hasilProses_(d, m) : hasilPenyesuaian_(d, m);
    const tidakAda = hasil.jurnal.map(function (j) { return j.akun; }).filter(function (k) { return !d.akunAktif[k]; });
    if (tidakAda.length) throw new Error('Akun ' + unik_(tidakAda).join(', ') + ' belum ada atau nonaktif di COA klien. Tambahkan/aktifkan dulu.');

    const J = JENIS_AUTO[jenis];
    const noBukti = J.awalan + '-' + d.tahun + '-' + ('0' + m).slice(-2);
    const tgl = Utilities.parseDate(akhirBulan_(d.tahun, m), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
    const rows = hasil.jurnal.map(function (j, i) {
      return ['AUTO-' + d.tahun + ('0' + m).slice(-2) + '-' + J.sumber + '-' + (i + 1), tgl, teksAman_(noBukti), teksAman_(j.akun), null,
        teksAman_(j.uraian), j.debet || '', j.kredit || '', 'Aktif', J.sumber, '', '', ''];
    });
    const jm = ss.getSheetByName('JM');
    const rencana = rencanaSlot_(bacaIsi_(jm), noBukti, rows.length, INPUT_MAX_ROW);
    rencana.tulis.forEach(function (baris, i) { tulisBaris_(jm, baris, [rows[i]], LAYOUT.JM.rumus); });
    const kosong = ['', '', '', '', null, '', '', '', '', '', '', '', ''];
    rencana.kosongkan.forEach(function (baris) { tulisBaris_(jm, baris, [kosong], LAYOUT.JM.rumus); });
    if (jenis === 'PROSES' && d.stokSheet) tulisStok_(d.stokSheet, d.stokIsi, m, hasil.stok);

    const waktu = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
    simpanConfig_(ss, J.kunci + m, sidikHash_(hasil) + '|' + waktu);
    catatLog_(ss, email, jenis === 'PROSES' ? 'proses bulan' : 'penyesuaian', 'JM', noBukti,
      '', JSON.stringify(hasil.jurnal), 'Bulan ' + m);
    SpreadsheetApp.flush();
    return { noBukti: noBukti, jumlahJurnal: rows.length, jumlahBarang: (hasil.stok || []).length, waktu: waktu };
  } finally {
    lock.releaseLock();
  }
}

/** Semua bahan perhitungan dibaca sekali; tanggal diubah ke 'yyyy-MM-dd' di zona sheet (hindari geser hari antar zona). */
function bacaDataProses_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  const s = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim(); };
  const cfg = bacaConfig_(ss);
  const d = {
    tahun: tahunBuku_(ss),
    jenis: String(ss.getSheetByName('PROFIL').getRange('B10').getValue()).toUpperCase(),
    metode: String((cfg.METODE_STOK || {}).nilai || 'RATA_RATA').toUpperCase(),
    akunAktif: bacaCoa_(ss).set,
    beli: [], jual: [], awalBarang: {}, stokSheet: null, stokIsi: [], aset: [], jadwal: []
  };
  const beli = ss.getSheetByName('REGISTER_BELI'), jual = ss.getSheetByName('REGISTER_JUAL');
  if (beli) d.beli = bacaIsi_(beli).filter(aktif_(14)).map(function (r) {
    return { tanggal: s(r[1]), kode: String(r[4]).trim(), qty: +r[7] || 0, dpp: +r[9] || 0, ppn: +r[10] || 0, pph22: +r[11] || 0, cara: String(r[13]).trim() };
  });
  if (jual) d.jual = bacaIsi_(jual).filter(aktif_(17)).map(function (r) {
    return { tanggal: s(r[1]), kode: String(r[5]).trim(), qty: +r[8] || 0, dpp: +r[10] || 0, ppn: +r[11] || 0, pph22: +r[12] || 0, cara: String(r[16]).trim() };
  });
  if (d.jenis === 'DAGANG') {
    d.stokSheet = ss.getSheetByName('MUTASI_STOK');
    if (!d.stokSheet) throw new Error('Tab MUTASI_STOK tidak ditemukan di spreadsheet klien.');
    d.stokIsi = d.stokSheet.getRange(2, 1, STOK_MAX_ROW - 1, 14).getValues().filter(function (r) { return String(r[1]).trim() && +r[0] >= 1; });
    const shB = sheetBarang_(ss);
    shB.getRange(2, 1, Math.min(BARANG_MAX_ROW, shB.getMaxRows()) - 1, 6).getValues().forEach(function (r) {
      const k = String(r[0]).trim();
      if (k && (+r[3] || +r[5])) d.awalBarang[k] = { qty: +r[3] || 0, nilai: +r[5] || 0 };
    });
  }
  const at = ss.getSheetByName('ASET_TETAP');
  if (at) at.getRange(2, 1, Math.min(199, at.getMaxRows() - 1), 10).getValues().forEach(function (r, i) {
    if (String(r[5]).trim() && r[6] !== '') d.aset.push({ baris: i + 2, nama: String(r[5]), akum: String(r[3]).trim(), beban: String(r[4]).trim(),
      tgl: s(r[6]), tarif: +r[7] || 0, harga: +r[8] || 0, akumAwal: +r[9] || 0 });
  });
  const pj = pastikanPenyesuaian_(ss);
  if (pj.getLastRow() > 1) pj.getRange(2, 1, pj.getLastRow() - 1, HEADER_PENYESUAIAN.length).getValues().forEach(function (r, i) {
    if (String(r[1]).trim() || String(r[2]).trim()) d.jadwal.push({ baris: i + 2, jenis: String(r[0]).trim(), uraian: String(r[1]).trim(),
      debet: String(r[2]).trim().split(' ')[0], kredit: String(r[3]).trim().split(' ')[0], mulai: s(r[4]),
      jumlahBulan: +r[5], nilai: +r[6], status: String(r[7]).trim() });
  });
  return d;
}

function aktif_(kolStatus) {
  return function (r) { return String(r[kolStatus]).trim().toLowerCase() === 'aktif'; };
}

function hasilProses_(d, m) {
  if (d.jenis === 'MANUFAKTUR') throw new Error('Proses stok modul Manufaktur (bahan baku, WIP, barang jadi) belum didukung.');
  if (d.jenis !== 'DAGANG') return { stok: [], jurnal: [] }; // Jasa: tidak ada register & stok; KK_NRC sudah berumus
  if (d.metode !== 'RATA_RATA') throw new Error('Metode persediaan ' + d.metode + ' belum didukung. Saat ini hanya RATA_RATA (rata-rata tertimbang per bulan).');
  const awal = m === 1 ? d.awalBarang : saldoAkhirStok_(d.stokIsi, m - 1);
  const bulanIni = function (x) { return bulanDari_(x.tanggal, d.tahun) === m; };
  const beli = d.beli.filter(bulanIni), jual = d.jual.filter(bulanIni);
  const stok = hitungStokBulan_(awal, beli, jual);
  return { stok: stok, jurnal: jurnalProses_(m, d.tahun, beli, jual, stok) };
}

function hasilPenyesuaian_(d, m) {
  return { jurnal: jurnalPenyesuaian_(m, d.tahun, d.aset, d.jadwal) };
}

function statusSatu_(cfg, jenis, m, hitung) {
  const simpan = cfg[JENIS_AUTO[jenis].kunci + m];
  if (!simpan) return { status: 'Belum diproses' };
  const bagian = String(simpan.nilai).split('|');
  let sekarang;
  try { sekarang = sidikHash_(hitung()); } catch (e) { return { status: 'Ada perubahan setelah diproses', waktu: bagian[1], catatan: e.message }; }
  return { status: sekarang === bagian[0] ? 'Sudah diproses' : 'Ada perubahan setelah diproses', waktu: bagian[1] };
}

function sidikHash_(hasil) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, sidik_(hasil), Utilities.Charset.UTF_8));
}

/** Tulis ulang seluruh blok MUTASI_STOK: baris bulan m diganti, bulan lain tetap, urut bulan lalu kode. */
function tulisStok_(sh, isiLama, m, stok) {
  const baru = isiLama.filter(function (r) { return +r[0] !== m; }).map(function (r) {
    return [+r[0], String(r[1]).trim()].concat(r.slice(4, 14));
  });
  stok.forEach(function (s) {
    baru.push([m, s.kode, s.qtyAwal, s.nilaiAwal, s.qtyMasuk, s.nilaiMasuk, s.qtyKeluar, s.hpp, s.qtyAkhir, s.nilaiAkhir, s.rata, 'Diproses']);
  });
  baru.sort(function (a, b) { return a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0); });
  if (baru.length > STOK_MAX_ROW - 1) throw new Error('MUTASI_STOK penuh (maksimal ' + (STOK_MAX_ROW - 1) + ' baris barang-bulan).');
  const n = Math.max(baru.length, isiLama.length);
  if (!n) return;
  const nama = function (kol, r) {
    return '=IF(B' + r + '="","",IFERROR(INDEX(MASTER_BARANG!$' + kol + '$2:$' + kol + '$' + BARANG_MAX_ROW + ',MATCH(B' + r +
      ',MASTER_BARANG!$A$2:$A$' + BARANG_MAX_ROW + ',0)),""))';
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = i + 2, x = baru[i];
    out.push(x ? [x[0], teksAman_(x[1]), nama('B', r), nama('C', r)].concat(x.slice(2))
      : ['', '', nama('B', r), nama('C', r), '', '', '', '', '', '', '', '', '', '']);
  }
  sh.getRange(2, 1, n, 14).setValues(out);
}

function bacaConfig_(ss) {
  const sh = ss.getSheetByName('_CONFIG');
  if (!sh) throw new Error('Tab _CONFIG tidak ditemukan di spreadsheet klien.');
  const o = {};
  sh.getDataRange().getValues().forEach(function (r, i) { if (i && String(r[0]).trim()) o[String(r[0]).trim()] = { baris: i + 1, nilai: r[1] }; });
  return o;
}

function simpanConfig_(ss, kunci, nilai, keterangan) {
  const sh = ss.getSheetByName('_CONFIG');
  const ada = bacaConfig_(ss)[kunci];
  if (ada) sh.getRange(ada.baris, 2).setValue(nilai);
  else sh.appendRow([kunci, nilai, keterangan || 'Sidik hasil & waktu posting otomatis (jangan diubah manual)']);
}

/** Tab jadwal amortisasi & akrual; dibuat otomatis untuk klien lama yang belum punya. */
function pastikanPenyesuaian_(ss) {
  let sh = ss.getSheetByName('PENYESUAIAN');
  if (sh) return sh;
  sh = ss.insertSheet('PENYESUAIAN');
  sh.setTabColor('#B6D7A8');
  sh.getRange(1, 1, 1, HEADER_PENYESUAIAN.length).setValues([HEADER_PENYESUAIAN])
    .setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#1E3A5F');
  sh.getRange('E2:E').setNumberFormat('yyyy-mm-dd');
  sh.getRange('G2:G').setNumberFormat('#,##0;(#,##0);"-"');
  sh.setFrozenRows(1);
  return sh;
}

// ---------------------------------------------------------------- logika murni

function r2_(x) { return Math.round(x * 100) / 100; }

function unik_(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

/** 'yyyy-MM-dd' -> 1..12 bila di tahun buku, selain itu 0. */
function bulanDari_(tgl, tahun) {
  const m = /^(\d{4})-(\d{2})/.exec(String(tgl));
  return m && +m[1] === tahun ? +m[2] : 0;
}

function akhirBulan_(tahun, m) {
  return tahun + '-' + ('0' + m).slice(-2) + '-' + new Date(Date.UTC(tahun, m, 0)).getUTCDate();
}

/** Saldo akhir per barang dari baris MUTASI_STOK bulan m (kolom K qty, L nilai). */
function saldoAkhirStok_(isi, m) {
  const o = {};
  isi.forEach(function (r) { if (+r[0] === m) o[String(r[1]).trim()] = { qty: +r[10] || 0, nilai: +r[11] || 0 }; });
  return o;
}

/**
 * Rata-rata tertimbang per bulan: harga = (nilai awal + nilai masuk) / (qty awal + qty masuk).
 * HPP dibulatkan rupiah; bila stok habis, seluruh nilai jadi HPP supaya tidak tersisa nilai tanpa barang.
 */
function hitungStokBulan_(awal, beli, jual) {
  const s = {};
  const ambil = function (k) { return s[k] || (s[k] = { kode: k, qtyAwal: 0, nilaiAwal: 0, qtyMasuk: 0, nilaiMasuk: 0, qtyKeluar: 0 }); };
  Object.keys(awal).forEach(function (k) { const x = ambil(k); x.qtyAwal = r2_(awal[k].qty); x.nilaiAwal = Math.round(awal[k].nilai); });
  beli.forEach(function (b) { const x = ambil(b.kode); x.qtyMasuk = r2_(x.qtyMasuk + b.qty); x.nilaiMasuk = Math.round(x.nilaiMasuk + b.dpp); });
  jual.forEach(function (j) { const x = ambil(j.kode); x.qtyKeluar = r2_(x.qtyKeluar + j.qty); });
  const minus = [];
  const out = Object.keys(s).sort().map(function (k) {
    const x = s[k], qtyAda = r2_(x.qtyAwal + x.qtyMasuk), nilaiAda = x.nilaiAwal + x.nilaiMasuk;
    x.qtyAkhir = r2_(qtyAda - x.qtyKeluar);
    if (x.qtyAkhir < 0) minus.push(k + ' (tersedia ' + qtyAda + ', keluar ' + x.qtyKeluar + ')');
    x.hpp = x.qtyAkhir === 0 ? nilaiAda : qtyAda > 0 ? Math.round(x.qtyKeluar * nilaiAda / qtyAda) : 0;
    x.nilaiAkhir = nilaiAda - x.hpp;
    x.rata = x.qtyAkhir > 0 ? r2_(x.nilaiAkhir / x.qtyAkhir) : 0;
    return x;
  }).filter(function (x) { return x.qtyAwal || x.nilaiAwal || x.qtyMasuk || x.qtyKeluar; });
  if (minus.length) throw new Error('Stok minus, HPP tidak bisa dihitung: ' + minus.join('; ') + '. Periksa Register Beli/Jual atau saldo awal barang.');
  return out;
}

/** Jurnal ringkas per bulan dari register + HPP. Baris nol dibuang. */
function jurnalProses_(m, tahun, beli, jual, stok) {
  const bln = NAMA_BULAN[m - 1] + ' ' + tahun;
  const akunBayar = function (cara, kredit) { return cara === 'Kas' ? AKUN.kas : cara === 'Bank' ? AKUN.bank : kredit; };
  const jml = {}; // kunci: akun|D/K|uraian -> nilai
  const tambah = function (akun, sisi, uraian, v) { if (v) { const k = akun + '|' + sisi + '|' + uraian; jml[k] = (jml[k] || 0) + v; } };
  beli.forEach(function (b) {
    tambah(AKUN.persediaan, 'D', 'Pembelian ' + bln, b.dpp);
    tambah(AKUN.ppnMasukan, 'D', 'PPN masukan pembelian ' + bln, b.ppn);
    tambah(AKUN.pph22, 'D', 'PPh 22 pembelian ' + bln, b.pph22);
    tambah(akunBayar(b.cara, AKUN.utang), 'K', 'Pembelian ' + bln + ' (' + b.cara + ')', b.dpp + b.ppn + b.pph22);
  });
  jual.forEach(function (j) {
    tambah(akunBayar(j.cara, AKUN.piutang), 'D', 'Penjualan ' + bln + ' (' + j.cara + ')', j.dpp + j.ppn - j.pph22);
    tambah(AKUN.pph22, 'D', 'PPh 22 dipungut atas penjualan ' + bln, j.pph22);
    tambah(AKUN.penjualan, 'K', 'Penjualan ' + bln, j.dpp);
    tambah(AKUN.ppnKeluaran, 'K', 'PPN keluaran penjualan ' + bln, j.ppn);
  });
  const hpp = stok.reduce(function (t, x) { return t + x.hpp; }, 0);
  tambah(AKUN.hpp, 'D', 'HPP ' + bln + ' (rata-rata tertimbang)', hpp);
  tambah(AKUN.persediaan, 'K', 'HPP ' + bln + ' (rata-rata tertimbang)', hpp);
  return keBaris_(jml);
}

/**
 * Penyusutan garis lurus sama dengan rumus ASET_TETAP template: per bulan = ROUND(harga x tarif / 12),
 * mulai bulan perolehan (atau Januari untuk aset tahun lalu), berhenti saat nilai buku awal habis.
 * Jadwal PENYESUAIAN: Nilai_Total dibagi rata Jumlah_Bulan mulai Bulan_Mulai; sisa pembulatan masuk bulan terakhir.
 */
function jurnalPenyesuaian_(m, tahun, aset, jadwal) {
  const bln = NAMA_BULAN[m - 1] + ' ' + tahun;
  const jml = {};
  const tambah = function (akun, sisi, uraian, v) { if (v) { const k = akun + '|' + sisi + '|' + uraian; jml[k] = (jml[k] || 0) + v; } };
  aset.forEach(function (a) {
    const t = /^(\d{4})-(\d{2})/.exec(a.tgl);
    if (!t) throw new Error('ASET_TETAP baris ' + a.baris + ' (' + a.nama + '): Tgl_Perolehan tidak valid.');
    if (+t[1] > tahun) return;
    const mulai = +t[1] === tahun ? +t[2] : 1, nb = a.harga - a.akumAwal, per = Math.round(a.harga * a.tarif / 12);
    const sd = function (k) { return Math.min(nb, per * Math.max(0, k - mulai + 1)); };
    const v = sd(m) - sd(m - 1);
    if (v <= 0) return;
    if (!a.akum || !a.beban) throw new Error('ASET_TETAP baris ' + a.baris + ' (' + a.nama + '): Kode_Akum dan Kode_Beban wajib diisi.');
    tambah(a.beban, 'D', 'Penyusutan aset tetap ' + bln, v);
    tambah(a.akum, 'K', 'Penyusutan aset tetap ' + bln, v);
  });
  jadwal.forEach(function (j) {
    if (j.status && j.status.toLowerCase() !== 'aktif') return;
    const ke = 'PENYESUAIAN baris ' + j.baris + ': ';
    const t = /^(\d{4})-(\d{2})/.exec(j.mulai);
    if (!t) throw new Error(ke + 'Bulan_Mulai wajib diisi tanggal.');
    if (!j.debet || !j.kredit) throw new Error(ke + 'Akun_Debet dan Akun_Kredit wajib diisi.');
    if (!(j.jumlahBulan >= 1 && j.jumlahBulan === Math.floor(j.jumlahBulan))) throw new Error(ke + 'Jumlah_Bulan harus bilangan bulat >= 1.');
    if (!(j.nilai > 0)) throw new Error(ke + 'Nilai_Total harus lebih dari 0.');
    const i = (tahun - +t[1]) * 12 + m - +t[2];
    if (i < 0 || i >= j.jumlahBulan) return;
    const per = Math.round(j.nilai / j.jumlahBulan);
    const v = i === j.jumlahBulan - 1 ? Math.round(j.nilai) - per * (j.jumlahBulan - 1) : per;
    const uraian = (j.jenis || 'Penyesuaian') + ' ' + bln + (j.uraian ? ' - ' + j.uraian : '');
    tambah(j.debet, 'D', uraian, v);
    tambah(j.kredit, 'K', uraian, v);
  });
  return keBaris_(jml);
}

function keBaris_(jml) {
  const out = Object.keys(jml).map(function (k) {
    const p = k.split('|'), v = Math.round(jml[k] * 100) / 100;
    return { akun: p[0], uraian: p[2], debet: p[1] === 'D' ? v : 0, kredit: p[1] === 'K' ? v : 0 };
  }).filter(function (x) { return x.debet || x.kredit; });
  const d = out.reduce(function (t, x) { return t + x.debet; }, 0), k = out.reduce(function (t, x) { return t + x.kredit; }, 0);
  if (Math.round(d * 100) !== Math.round(k * 100)) throw new Error('Jurnal otomatis tidak seimbang (' + d + ' vs ' + k + '). Hubungi pengembang.');
  return out.sort(function (a, b) { return (b.debet ? 1 : 0) - (a.debet ? 1 : 0); }); // debet dulu, lalu kredit
}

/** Teks kanonik hasil: sama persis bila menjalankan ulang akan menulis hasil yang sama. */
function sidik_(hasil) {
  return JSON.stringify({ j: hasil.jurnal, s: (hasil.stok || []).map(function (x) {
    return [x.kode, x.qtyAwal, x.nilaiAwal, x.qtyMasuk, x.nilaiMasuk, x.qtyKeluar, x.hpp]; }) });
}

/**
 * Baris tujuan di JM: pakai ulang baris bukti otomatis lama & baris kosong di tengah, sisanya ditambah di bawah.
 * Baris lama yang tidak terpakai dikosongkan. Nomor baris transaksi manual tidak pernah bergeser.
 */
function rencanaSlot_(isi, noBukti, jumlah, maks) {
  const lama = [], kosong = [];
  isi.forEach(function (r, i) {
    if (String(r[2]).trim().toUpperCase() === noBukti.toUpperCase()) lama.push(i + 2);
    else if (String(r[0]).trim() === '') kosong.push(i + 2);
  });
  const slot = lama.concat(kosong).sort(function (a, b) { return a - b; });
  const tulis = slot.slice(0, jumlah);
  for (let b = isi.length + 2; tulis.length < jumlah; b++) tulis.push(b);
  if (tulis.length && tulis[tulis.length - 1] > maks) throw new Error('Tab JM sudah penuh (rumus template hanya sampai baris ' + maks + ').');
  return { tulis: tulis, kosongkan: lama.filter(function (b) { return tulis.indexOf(b) === -1; }) };
}

if (typeof module !== 'undefined') {
  module.exports = { AKUN: AKUN, hitungStokBulan_: hitungStokBulan_, jurnalProses_: jurnalProses_, jurnalPenyesuaian_: jurnalPenyesuaian_,
    rencanaSlot_: rencanaSlot_, sidik_: sidik_, bulanDari_: bulanDari_, akhirBulan_: akhirBulan_, saldoAkhirStok_: saldoAkhirStok_ };
}
