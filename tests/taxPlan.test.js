// Jalankan: node tests/taxPlan.test.js
const assert = require('assert');
global.ambilAngka_ = require('../src/KoreksiFiskal.js').ambilAngka_;
const T = require('../src/TaxPlan.js');

// angkaTaxPlan_: label LABA_RUGI kolom D dan REKON_FISKAL kolom C; DAGANG maupun JASA; baris tidak ada = null.
const LR = [[], [], [], [], ['Kode', 'Uraian', 'Bulan', 'Akumulasi'], ['', 'PENJUALAN BERSIH', 0, 1000], ['5511', 'Beban Pokok Penjualan', 0, 600],
  ['', 'LABA KOTOR', 0, 400], ['', 'JUMLAH BEBAN USAHA', 0, 150], ['', 'LABA SEBELUM PAJAK', 0, 250]];
const RF = [[], [], [], [], [], ['', 'PPh Badan Terutang (Sesuai Tarif di PROFIL)', 55], ['', 'Angsuran PPh Pasal 25 per Bulan (Dibagi 12)', 4]];
assert.deepStrictEqual(T.angkaTaxPlan_({ LABA_RUGI: LR, REKON_FISKAL: RF }), [1000, 600, 400, 150, 250, 55, 4]);
const LRJ = [[], [], [], [], [], ['', 'PENDAPATAN JASA BERSIH', 0, 900], ['', 'TOTAL BEBAN LANGSUNG JASA', 0, 300], ['', 'LABA KOTOR JASA', 0, 600]];
assert.deepStrictEqual(T.angkaTaxPlan_({ LABA_RUGI: LRJ, REKON_FISKAL: [] }).slice(0, 4), [900, 300, 600, null]);
assert.strictEqual(T.ANGKA_TAXPLAN.length, 7);

// bulanBelumSiap_: bulan bukan Locked yang Belum diproses / berubah setelah diproses.
const B = (m, periode, p, j) => ({ bulan: m, nama: 'B' + m, periode, proses: { status: p }, penyesuaian: { status: j } });
assert.deepStrictEqual(T.bulanBelumSiap_([B(1, 'Locked', 'Ada perubahan setelah diproses', 'Sudah diproses'),
  B(2, 'Final', 'Sudah diproses', 'Sudah diproses'), B(3, 'Draft', 'Sudah diproses', 'Ada perubahan setelah diproses'),
  B(4, 'Draft', 'Belum diproses', 'Belum diproses')]), ['B3', 'B4']);

// logTaxPlan_: hanya baris sesudah Mulai; export & catatan tax plan sendiri tidak ditampilkan.
const LOG = [['Waktu', 'Email', 'Aksi'], ['t1', 'a', 'ubahBarang'], ['t2', 'a', 'taxPlanMulai'], ['t3', 'a', 'edit', 'JUAL', '5', 'x', 'y', 'alasan'],
  ['t4', 'a', 'export pdf'], ['t4b', 'a', 'proses bulan'], ['t4c', 'a', 'export tampilan akhir xlsx'], ['t5', 'a', 'ubahAset', 'ASET_TETAP', '7', 'p', 'q', 'r']];
assert.deepStrictEqual(T.logTaxPlan_(LOG, 3).map((r) => r[2]), ['edit', 'ubahAset']);
assert.deepStrictEqual(T.logTaxPlan_(LOG, 99), []);

console.log('taxPlan.test.js OK');
