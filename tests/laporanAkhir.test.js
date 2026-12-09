// Jalankan: node tests/laporanAkhir.test.js
const assert = require('assert');
Object.assign(global, require('../src/Laporan.js'), { TANDA_DRAFT: '[DRAFT] ',
  TAB_ARUS: ['HPP', 'HPP_PRODUKSI', 'LABA_RUGI', 'BEBAN', 'MUTASI_KAS', 'EKUITAS'] });
const A = require('../src/LaporanAkhir.js');

const tahunan = { periode: 'Tahunan', format: 'Dua Kolom' };
const profil = { nama: 'CV. XYZ', penandatangan: 'Budi', jabatan: 'Direktur', kotaTgl: 'Sidoarjo, 21 April 2026', tahun: 2025, tarif: 0.11, draft: false };

// --- periode & kolom
assert.strictEqual(A.periodeAkhir_(tahunan, 2025, 'arus'), 'PERIODE JANUARI S/D DESEMBER 2025');
assert.strictEqual(A.periodeAkhir_(tahunan, 2025, 'posisi'), 'PER 31 DESEMBER 2025');
assert.strictEqual(A.periodeAkhir_({ periode: 2, format: 'Bulan Ini' }, 2024, 'posisi'), 'PER 29 FEBRUARI 2024');
assert.strictEqual(A.periodeAkhir_({ periode: 3, format: 'Dua Kolom' }, 2026, 'arus'), 'PERIODE JANUARI S/D MARET 2026');
assert.strictEqual(A.periodeAkhir_({ periode: 3, format: 'Bulan Ini' }, 2026, 'arus'), 'PERIODE MARET 2026');
assert.deepStrictEqual(A.kolomAkhir_('LABA_RUGI', tahunan), [3]);
assert.deepStrictEqual(A.kolomAkhir_('LABA_RUGI', { periode: 3, format: 'Bulan Ini' }), [2]);
assert.deepStrictEqual(A.kolomAkhir_('LABA_RUGI', { periode: 3, format: 'Dua Kolom' }), [2, 3]);
assert.deepStrictEqual(A.kolomAkhir_('NERACA', tahunan), [2]);
assert.strictEqual(A.format3_(20431290), '20.431.290');

// --- isi tab seperti template: baris 1-3 judul, 5 header, 6+ isi; [kode, uraian, C bulan ini, D akumulasi]
const tab = (rows) => ({ v: [['x'], ['x'], ['x'], [], ['Kode', 'Uraian', 'Bulan', 'Akum']].concat(rows.map((r) => r[0])),
  b: [[], [], [], [], []].concat(rows.map((r) => [false, !!r[1]])) });
const LR = tab([
  [['5501', 'Hasil Penjualan', 0, 4107870000]], [['5502', 'Retur & Potongan Penjualan', 0, 0]],
  [['', 'PENJUALAN BERSIH', 0, 4107870000], 1], [['5511', 'Beban Pokok Penjualan', 0, 3673383750]],
  [['', 'LABA KOTOR', 0, 434486250], 1], [['66xx', 'Beban Operasional', 0, 153129308]], [['77xx', 'Beban Umum & Administrasi', 0, 120040514]],
  [['', 'JUMLAH BEBAN USAHA', 0, 273169822], 1], [['', 'LABA USAHA', 0, 161316428], 1],
  [['8801', 'PENDAPATAN JASA GIRO', 0, 0]], [['8804', 'PEMBULATAN', 0, -474]], [['8805', 'LABA / (RUGI) SELISIH KURS', 0, 423629]],
  [['', 'JUMLAH PENDAPATAN / (BEBAN) LAIN-LAIN', 0, 423155], 1], [['', 'LABA SEBELUM PAJAK', 0, 161739583], 1],
  [['4414', 'Taksiran Pajak Penghasilan (PPh Badan)', 0, 20431290]], [['', 'LABA BERSIH SETELAH PAJAK', 0, 141308293], 1]]);
const blr = A.barisAkhir_(LR.v, LR.b, [3]);
assert.ok(!blr.some((x) => x.teks === 'Retur & Potongan Penjualan' || x.teks === 'PENDAPATAN JASA GIRO'), 'baris nol disembunyikan');
assert.deepStrictEqual(blr.filter((x) => x.gaya === 'jumlah').map((x) => x.teks), ['JUMLAH BEBAN USAHA', 'JUMLAH PENDAPATAN / (BEBAN) LAIN-LAIN']);
// rincian tanpa kepala yang ditutup "JUMLAH X" diberi kepala X (seperti contoh: BEBAN USAHA, P/K LAIN-LAIN)
assert.deepStrictEqual(blr.filter((x) => x.gaya === 'kepala').map((x) => x.teks), ['BEBAN USAHA', 'PENDAPATAN / (BEBAN) LAIN-LAIN']);
assert.strictEqual(blr[blr.findIndex((x) => x.teks === 'BEBAN USAHA') + 1].teks, 'Beban Operasional');
assert.deepStrictEqual(blr.find((x) => x.teks === 'LABA KOTOR'), { teks: 'LABA KOTOR', nilai: [434486250], gaya: 'total' });

// --- halaman biasa: kop, Rp, garis total ganda, tanda tangan dari PROFIL
const hlr = A.halamanBiasa_('LABA_RUGI', 'LAPORAN LABA / RUGI', 'PERIODE JANUARI S/D DESEMBER 2025', blr, [''], profil, true);
assert.deepStrictEqual(hlr.sel.slice(0, 3).map((r) => r[0].v), ['CV. XYZ', 'LAPORAN LABA / RUGI', 'PERIODE JANUARI S/D DESEMBER 2025']);
assert.strictEqual(hlr.sel[2][0].bb, 'tebal');
const laba = hlr.sel.find((r) => r[0] && r[0].v === 'LABA KOTOR');
assert.deepStrictEqual([laba[3].v, laba[3].rp, laba[3].bt, laba[3].bb], [434486250, true, 'tipis', 'ganda']);
const ttd = hlr.sel.slice(-5).map((r) => (r[2] || {}).v);
assert.deepStrictEqual(ttd, ['SIDOARJO, 21 APRIL 2026', 'CV. XYZ', undefined, 'Budi', 'DIREKTUR']);
const draf = A.halamanBiasa_('X', 'NERACA', '', [], [''], Object.assign({}, profil, { draft: true }), false);
assert.strictEqual(draf.sel[1][0].v, '[DRAFT] NERACA');

// --- neraca dua sisi: total aktiva & pasiva sejajar di baris yang sama, baris KONTROL dibuang
const NRC = tab([
  [['', 'AKTIVA LANCAR'], 1], [['1101', 'Kas & Setara Kas', 212269824]], [['1131', 'Piutang Usaha', 0]], [['1151', 'Persediaan', 438984363]],
  [['', 'JUMLAH AKTIVA LANCAR', 651254187], 1], [['', 'ASET TETAP'], 1], [['2230', 'Kendaraan', 220450000]], [['2240', 'Inventaris Kantor', 29200000]],
  [['', 'Harga Perolehan Aset Tetap', 249650000], 1], [['', 'Akumulasi Penyusutan Aset Tetap', -249650000]], [['', 'NILAI BUKU ASET TETAP', 0], 1],
  [['', 'TOTAL AKTIVA', 651254187], 1], [['', ''], 0], [['', 'KEWAJIBAN LANCAR'], 1], [['339x', 'Hutang Pajak', 2251890]],
  [['', 'JUMLAH KEWAJIBAN LANCAR', 2251890], 1], [['', 'EKUITAS'], 1], [['4401', 'Modal Disetor', 500000000]], [['4410', 'Saldo Laba', 257694004]],
  [['4420', 'Prive (Pengurang)', -250000000]], [['', 'Laba / (Rugi) Tahun Berjalan', 141308293]], [['', 'JUMLAH EKUITAS', 649002297], 1],
  [['', 'TOTAL KEWAJIBAN & EKUITAS', 651254187], 1], [['', 'KONTROL SELISIH NERACA (Harus 0)', 0], 1]]);
const bn = A.barisAkhir_(NRC.v, NRC.b, [2]);
assert.ok(!bn.some((x) => /KONTROL/.test(x.teks || '')));
const hn = A.halamanNeraca_(bn, 'PER 31 DESEMBER 2025', profil);
const barisTotal = hn.sel.find((r) => r[0] && r[0].v === 'TOTAL AKTIVA');
assert.strictEqual(barisTotal[2].v, 'TOTAL KEWAJIBAN & EKUITAS');
assert.deepStrictEqual([barisTotal[1].v, barisTotal[3].v], [651254187, 651254187]);
assert.ok(hn.sel.some((r) => r[0] && r[0].v === 'AKTIVA LANCAR :' && r[0].u && r[0].i));
assert.ok(hn.sel.some((r) => r[2] && r[2].v === 'EKUITAS :' && r[2].bl), 'garis tegak di sisi kanan');

// --- beban: tiap kelompok berjudul sendiri dengan bintang; TOTAL BEBAN USAHA tidak diulang
const BY = tab([[['', 'BEBAN OPERASIONAL'], 1], [['6601', 'Beban Gaji Karyawan', 0, 151000000]], [['6602', 'Beban Lain', 0, 0]], [['6611', 'Beban Bensin', 0, 2129308]],
  [['', 'TOTAL BEBAN OPERASIONAL', 0, 153129308], 1], [['', '']], [['', 'BEBAN UMUM & ADMINISTRASI'], 1], [['7701', 'Beban Gaji Staff', 0, 64800000]],
  [['', 'TOTAL BEBAN UMUM & ADMINISTRASI', 0, 64800000], 1], [['', '']], [['', 'TOTAL BEBAN USAHA', 0, 217929308], 1]]);
const hb = A.halamanBeban_(A.barisAkhir_(BY.v, BY.b, [3]), 'PERIODE JANUARI S/D DESEMBER 2025', [''], profil);
const judulB = hb.sel.filter((r) => r[0] && r[0].size === 14).map((r) => r[0].v);
assert.deepStrictEqual(judulB, ['BEBAN OPERASIONAL', 'BEBAN UMUM & ADMINISTRASI']);
assert.ok(hb.sel.some((r) => r[0] && r[0].v === '*' && r[1].v === 'Beban Bensin'));
assert.ok(!hb.sel.some((r) => r[0] && /TOTAL BEBAN USAHA/.test(r[0].v)));
assert.ok(!hb.sel.some((r) => r[1] && r[1].v === 'Beban Lain'));

// --- aset tetap per kelompok + grand total
const AT = { v: [['No', 'Kelompok_Aset', 'Kode', 'Akum', 'Beban', 'Nama_Aset', 'Tgl', 'Tarif', 'Harga', 'AkumAwal', 'NBAwal', 'PerBulan', 'BulanIni', 'SdPeriode', 'AkumAkhir', 'NBAkhir'],
  [1, 'Inventaris', '2240', '', '', 'Meja', '2021-03', 0.25, 4500000, 4312500, 187500, 93750, 0, 187500, 4500000, 0],
  [2, 'Inventaris', '2240', '', '', 'Kursi', '2021-03', 0.25, 1200000, 1150000, 50000, 25000, 0, 50000, 1200000, 0],
  [3, 'Kendaraan', '2230', '', '', 'Ban + Velg', '2021-12', 0.25, 5450000, 4144271, 1305729, 113542, 0, 1305729, 5450000, 0],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']] };
const ha = A.halamanAset_(AT.v, tahunan, profil);
const teksA = ha.sel.map((r) => (r[1] && r[1].v) || (r[0] && r[0].v));
assert.ok(teksA.includes('TOTAL INVENTARIS') && teksA.includes('TOTAL KENDARAAN') && teksA.includes('GRAND TOTAL'));
const grand = ha.sel.find((r) => r[0] && r[0].v === 'GRAND TOTAL');
assert.deepStrictEqual(grand.slice(4).map((c) => c.v), [11150000, 9606771, 1543229, 1543229, 11150000, 0]);
assert.strictEqual(ha.sel.find((r) => r[1] && r[1].v === 'MEJA')[2].v, 'Mar-21');
assert.strictEqual(ha.sel.find((r) => r[0] && r[0].bg)[5].v, 'AKUM. PENY. PER 31 DES 2024');

// --- angsuran PPh 25: dari teks uraian REKON_FISKAL, dibulatkan ke atas ratusan
const RK = { v: [['x'], ['x'], ['x'], [], ['Kode', 'Uraian', 'Jumlah'], ['', 'Laba Komersial Sebelum Pajak', 161739583],
  ['', 'Laba Kena Pajak Pembulatan (Ribuan Ke Bawah)', 185739000], ['', 'PPh Badan Terutang (Sesuai Tarif di PROFIL)', 20431290],
  ['1147', 'Kredit Pajak PPh Pasal 22', 0], ['1149', 'Kredit Pajak PPh Pasal 23', 0], ['1150', 'Kredit Pajak PPh Pasal 25', 19907700],
  ['', 'PERHITUNGAN ANGSURAN PPH PASAL 25 TAHUN BERIKUTNYA'], ['', 'Dasar PPh Terutang (Dikurangi Kredit PPh 22/23)', 20431290],
  ['', 'Angsuran PPh Pasal 25 per Bulan (Dibagi 12)', 1702608]], b: [] };
const hp = A.halamanPph25_(RK.v, profil);
assert.strictEqual(hp.sel[1][0].v, 'PERHITUNGAN ANGSURAN PPH PASAL 25 TAHUN 2026');
const nilaiP = hp.sel.filter((r) => r[3] && r[3].rp).map((r) => [r[0].v === '*' ? r[1].v : r[0].v, r[3].v]);
assert.deepStrictEqual(nilaiP, [['Laba Sebelum Pajak (Fiskal, dibulatkan)', 185739000], ['11% x Rp 185.739.000', 20431290], ['Jumlah Pajak Terutang', 20431290],
  ['      Rp 20.431.290  : 12 bulan', 1702608], ['Angsuran PPh Pasal 25 per bulan (dibulatkan)', 1702700]]);
assert.ok(!hp.sel.some((r) => r[0] && r[0].v === '*'), 'tanpa bintang seperti contoh');

// --- susunAkhir_: urutan, rekon & CALK hanya tahunan, rekon berhenti sebelum bagian angsuran
const semua = A.susunAkhir_({ LABA_RUGI: LR, NERACA: NRC, BEBAN: BY, ASET_TETAP: AT, REKON_FISKAL: RK, CALK: { v: [[], [], [], [], [], ['1.', 'UMUM'], ['', 'Teks penjelasan']], b: [[], [], [], [], [], [false, true], []] } }, tahunan, profil);
assert.deepStrictEqual(semua.map((h) => h.nama), ['LABA_RUGI', 'NERACA', 'BEBAN', 'ASET_TETAP', 'REKON_FISKAL', 'PPH_25', 'CALK']);
assert.ok(!semua[4].sel.some((r) => r[0] && /Dasar PPh/.test(r[0].v)));
const bulanan = A.susunAkhir_({ LABA_RUGI: tab([[['5501', 'Hasil Penjualan', 100, 300]], [['', 'LABA', 100, 300], 1]]), REKON_FISKAL: RK }, { periode: 3, format: 'Dua Kolom' }, profil);
assert.deepStrictEqual(bulanan.map((h) => h.nama), ['LABA_RUGI']);
assert.deepStrictEqual(bulanan[0].sel.find((r) => r[0] && r[0].v === 'Hasil Penjualan').slice(3).map((c) => c.v), [100, 300]);

console.log('laporanAkhir.test.js OK');
