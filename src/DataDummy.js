/**
 * Alat uji cepat (bukan fitur produksi): klien "dummy" (Dagang 2026), transaksi Januari s.d. Desember 2026,
 * lalu Proses & Penyesuaian tiap bulan. Semua lewat fungsi publik WebApp (validasi sama).
 * Jalankan buatDataDummy() dari editor Apps Script. Bila kena batas waktu 6 menit, jalankan lagi: bukti yang sudah
 * tersimpan dan bulan yang sudah diproses dilewati.
 * Pola: Januari sama seperti versi lama (angka Januari tidak berubah); Februari-Desember berulang tiap bulan
 * (beli kredit, 4 penjualan, beban rutin), hutang & piutang kredit dilunasi bulan berikutnya, harga naik tiap kuartal.
 * Angka harapan Januari (Bulan Ini, sebelum PPh badan): penjualan 63.950.000, HPP 46.064.286, laba sebelum pajak 7.935.714;
 * Kas 10.585.000, Bank 169.974.500, Piutang 23.587.500, Hutang usaha 13.764.000, total aset 228.734.214.
 * Angka harapan Tahunan 2026 (171 bukti, sebelum PPh badan): penjualan 529.840.000, HPP 387.596.072, beban usaha 121.200.000,
 * pendapatan lain 1.800.000, laba sebelum pajak 22.843.928; Kas 20.017.000, Bank 163.319.050, Piutang 33.727.350,
 * Persediaan 54.453.928, Hutang usaha 39.016.500 (diuji di tests/dataDummy.test.js dengan logika Proses.js).
 */
function buatDataDummy() {
  wajibPemilik();
  const mulai = Date.now();
  // Berhenti rapi sebelum batas 6 menit Apps Script, supaya tidak terputus di tengah simpanTransaksi.
  const habis = function () { return Date.now() - mulai > 4.5 * 60 * 1000; };
  let r = klienRows_().filter(function (x) { return String(x[1]).trim() === 'dummy' && String(x[7]).toLowerCase() === 'aktif'; })[0];
  const id = r ? String(r[0]) : buatKlienBaru('', { nama: 'dummy', npwp: '000000000000001', jenisUsaha: 'Dagang', tahun: '2026',
    kota: 'Jakarta', penandatangan: 'Direktur Dummy', periode: '1', format: 'Bulan Ini' }).idKlien;
  const ss = bukaKlien_(id);
  const BERAS = 'BRG-001', GULA = 'BRG-002'; // klien baru: barang pertama dibuat di PB-001 dengan urutan ini

  // Lanjut dari run sebelumnya: bukti yang No_Bukti-nya sudah ada di tab itu tidak disimpan ulang.
  const ada = {};
  Object.keys(LAYOUT).forEach(function (n) {
    ada[n] = {};
    bacaIsi_(ss.getSheetByName(n)).forEach(function (x) { ada[n][String(x[LAYOUT[n].no]).trim()] = true; });
  });
  const semua = transaksiDummy_(BARANG_BARU, BERAS, GULA).filter(function (t) { return !ada[t.sheet][t.noBukti]; });
  for (let i = 0; i < semua.length; i++) {
    if (habis()) { Logger.log('BELUM SELESAI: ' + (semua.length - i) + ' bukti lagi. Jalankan buatDataDummy lagi.'); return id; }
    const h = simpanTransaksi('', id, semua[i]);
    if (h.barangBaru.length) Logger.log('Barang baru: ' + h.barangBaru.join(', '));
  }
  Logger.log('Semua 171 bukti tersimpan.');
  const kodeBaru = bacaBarang_(ss).map(function (b) { return b.kode; }).join(',');
  if (kodeBaru !== BERAS + ',' + GULA) throw new Error('Kode barang tidak sesuai harapan: ' + kodeBaru);

  for (let m = 1; m <= 12; m++) {
    const cfg = bacaConfig_(ss);
    if (habis()) { Logger.log('BELUM SELESAI: proses mulai bulan ' + m + '. Jalankan buatDataDummy lagi.'); return id; }
    if (!cfg[JENIS_AUTO.PROSES.kunci + m]) Logger.log('Proses ' + m + ': ' + JSON.stringify(prosesBulan('', id, m)));
    if (!cfg[JENIS_AUTO.PENYESUAIAN.kunci + m]) Logger.log('Penyesuaian ' + m + ': ' + JSON.stringify(buatPenyesuaian('', id, m)));
  }
  const lap = muatLaporan('', id, 'Tahunan', 'Bulan Ini');
  lap.laporan.filter(function (l) { return l.tab === 'LABA_RUGI' || l.tab === 'NERACA'; }).forEach(function (l) {
    Logger.log('== ' + l.nama + '\n' + l.baris.map(function (b) { return b.join(' | '); }).join('\n'));
  });
  Logger.log('== CEK_KESEHATAN\n' + lap.cek.map(function (c) { return (c.ok ? 'HIJAU ' : 'MERAH ') + c.cek + ' | ' + c.a + ' | ' + c.b + ' | ' + c.selisih; }).join('\n'));
  Logger.log('Selesai. Klien dummy: ' + id + ' - ' + ss.getUrl());
  return id;
}

/** Daftar bukti Jan-Des 2026 (urut tanggal). B = nilai "barang baru" form register; BERAS/GULA = kode barang setelah dibuat. */
function transaksiDummy_(B, BERAS, GULA) {
  const tx = [], no = {}, sisa = {}; // sisa: hutang/piutang kredit yang belum dilunasi, kunci No_Bukti
  const nomor = function (p) { no[p] = (no[p] || 0) + 1; return p + '-' + ('00' + no[p]).slice(-3); };
  const tgl = function (m, d) { return '2026-' + ('0' + m).slice(-2) + '-' + ('0' + (d === 'akhir' ? new Date(Date.UTC(2026, m, 0)).getUTCDate() : d)).slice(-2); };
  const jurnal = function (sheet, p, m, d, uraian, baris) {
    tx.push({ sheet: sheet, tanggal: tgl(m, d), noBukti: nomor(p), uraian: uraian, pihak: '',
      baris: baris.map(function (b) { return { akun: b[0], debet: b[1] || '', kredit: b[2] || '' }; }) });
  };
  const reg = function (sheet, m, d, pihak, cara, items) {
    const t = { sheet: sheet, tanggal: tgl(m, d), noBukti: nomor(sheet === 'REGISTER_BELI' ? 'PB' : 'INV'), pihak: pihak, caraBayar: cara,
      noFaktur: '', noBukpot: '', tglBukpot: '',
      baris: items.map(function (b) { return { kodeBarang: b[0], namaBaru: b[1] || '', satuanBaru: b[2] || '', qty: b[3], harga: b[4], ppn: Math.round(b[3] * b[4] * 0.11), pph22: 0 }; }) };
    tx.push(t);
    if (cara === 'Kredit') sisa[t.noBukti] = { pihak: pihak, beli: sheet === 'REGISTER_BELI',
      total: t.baris.reduce(function (s, b) { return s + b.qty * b.harga + b.ppn; }, 0) };
  };
  const lunasi = function (m, d, noBukti) {
    const s = sisa[noBukti];
    delete sisa[noBukti];
    if (s.beli) jurnal('BANK', 'BK', m, d, 'Pelunasan ' + noBukti + ' ' + s.pihak, [['3331', s.total], ['1111', 0, s.total]]);
    else jurnal('BANK', 'BM', m, d, 'Pelunasan ' + noBukti + ' ' + s.pihak, [['1111', s.total], ['1130', 0, s.total]]);
  };
  const terbuka = function (beli) { return Object.keys(sisa).filter(function (k) { return sisa[k].beli === beli; }); };
  const rutinAkhir = function (m) {
    const bln = NAMA_BULAN_DUMMY[m - 1];
    jurnal('KAS', 'KK', m, 'akhir', 'Gaji staff ' + bln, [['7701', 8000000], ['1101', 0, 8000000]]);
    jurnal('KAS', 'KK', m, 'akhir', 'Beli ATK', [['7721', 350000], ['1101', 0, 350000]]);
    jurnal('BANK', 'BM', m, 'akhir', 'Jasa giro ' + bln, [['1111', 150000], ['8801', 0, 150000]]);
    jurnal('BANK', 'BK', m, 'akhir', 'Biaya administrasi bank', [['7761', 50000], ['1111', 0, 50000]]);
  };

  // Januari: sama persis dengan versi lama (urutan nomor bukti ikut).
  jurnal('BANK', 'BM', 1, 2, 'Setoran modal awal', [['1111', 200000000], ['4401', 0, 200000000]]);
  reg('REGISTER_BELI', 1, 3, 'PT Sumber Pangan', 'Kredit', [[B, 'Beras Premium 5 kg', 'Sak', 500, 60000], [B, 'Gula Pasir 1 kg', 'Kg', 1000, 14000]]);
  reg('REGISTER_BELI', 1, 5, 'CV Gula Manis', 'Bank', [[GULA, '', '', 500, 14500]]);
  reg('REGISTER_JUAL', 1, 6, 'Toko Makmur', 'Kas', [[BERAS, '', '', 100, 85000]]);
  reg('REGISTER_JUAL', 1, 9, 'PT Retail Jaya', 'Kredit', [[BERAS, '', '', 200, 84000], [GULA, '', '', 600, 19500]]);
  jurnal('KAS', 'KK', 1, 10, 'BBM pengiriman', [['6611', 500000], ['1101', 0, 500000]]);
  reg('REGISTER_JUAL', 1, 13, 'Warung Sejahtera', 'Bank', [[GULA, '', '', 300, 19000]]);
  reg('REGISTER_BELI', 1, 15, 'PT Sumber Pangan', 'Kredit', [[BERAS, '', '', 200, 62000]]);
  jurnal('BANK', 'BK', 1, 20, 'Bayar listrik Januari', [['7731', 1200000], ['1111', 0, 1200000]]);
  lunasi(1, 20, 'PB-001');
  reg('REGISTER_JUAL', 1, 22, 'Toko Makmur', 'Kredit', [[BERAS, '', '', 250, 85000]]);
  lunasi(1, 25, 'INV-002');
  jurnal('BANK', 'BK', 1, 26, 'Tarik tunai untuk kas', [['1109', 10000000], ['1111', 0, 10000000]]);
  jurnal('KAS', 'KM', 1, 26, 'Terima tarik tunai dari bank', [['1101', 10000000], ['1109', 0, 10000000]]);
  rutinAkhir(1);

  // Februari-Desember: stok per bulan beras +50 (beli 400, jual 350), gula tetap (beli 600, jual 600).
  for (let m = 2; m <= 12; m++) {
    const k = Math.floor((m - 1) / 3); // naik harga tiap kuartal: Apr, Jul, Okt
    const hutangLalu = terbuka(true), piutangLalu = terbuka(false);
    reg('REGISTER_BELI', m, 3, 'PT Sumber Pangan', 'Kredit', [[BERAS, '', '', 400, 62000 + 1000 * k], [GULA, '', '', 600, 14500 + 250 * k]]);
    reg('REGISTER_JUAL', m, 6, 'Toko Makmur', 'Kas', [[BERAS, '', '', 100, 85000 + 1500 * k]]);
    reg('REGISTER_JUAL', m, 9, 'PT Retail Jaya', 'Kredit', [[BERAS, '', '', 150, 84000 + 1500 * k], [GULA, '', '', 400, 19500 + 300 * k]]);
    jurnal('KAS', 'KK', m, 10, 'BBM pengiriman', [['6611', 500000], ['1101', 0, 500000]]);
    reg('REGISTER_JUAL', m, 13, 'Warung Sejahtera', 'Bank', [[GULA, '', '', 200, 19000 + 300 * k]]);
    jurnal('BANK', 'BK', m, 20, 'Bayar listrik ' + NAMA_BULAN_DUMMY[m - 1], [['7731', 1200000], ['1111', 0, 1200000]]);
    hutangLalu.forEach(function (n) { lunasi(m, 20, n); });
    reg('REGISTER_JUAL', m, 22, 'Toko Makmur', 'Kredit', [[BERAS, '', '', 100, 85000 + 1500 * k]]);
    piutangLalu.forEach(function (n) { lunasi(m, 25, n); });
    rutinAkhir(m);
  }
  return tx;
}

var NAMA_BULAN_DUMMY = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

if (typeof module !== 'undefined') module.exports = { transaksiDummy_: transaksiDummy_ };
