// Jalankan: node tests/masterCoa.test.js
const assert = require('assert');
const M = require('../src/MasterCoa.js');
const ROWS = [['Kode', 'Nama_Akun', 'Kategori', 'Saldo_Normal', 'Jenis_Usaha_Relevan', 'Status'],
  [1101, 'KAS', 'Aset Lancar', 'D', 'SEMUA', 'Aktif'],
  ['4101', 'PENJUALAN', 'Pendapatan', 'k', 'dagang, manufaktur', ''],
  ['', '', '', '', '', ''],
  ['5101', 'BEBAN JASA', 'Beban Langsung Jasa', 'D', 'JASA', 'Nonaktif']];

// barisKeCoa_: baris kosong dilewati, nomor baris sheet tetap benar, status kosong = aktif.
const coa = M.barisKeCoa_(ROWS.slice(1));
assert.deepStrictEqual(coa.map(function (c) { return [c.baris, c.kode, c.aktif]; }), [[2, '1101', true], [3, '4101', true], [5, '5101', false]]);
assert.deepStrictEqual(coa[1].jenis, ['DAGANG', 'MANUFAKTUR']);
assert.strictEqual(coa[1].saldoNormal, 'K');

// validasiCoa_: tambah baru.
const ok = { kode: ' 1102 ', nama: '  KAS  KECIL ', kategori: 'Aset Lancar', saldoNormal: 'd', jenis: ['jasa', 'DAGANG'] };
assert.deepStrictEqual(M.validasiCoa_(ok, ROWS, 0), ["'1102", 'KAS KECIL', 'Aset Lancar', 'D', 'JASA, DAGANG', 'Aktif']);
assert.deepStrictEqual(M.validasiCoa_(Object.assign({}, ok, { jenis: ['JASA', 'SEMUA'], status: 'Nonaktif' }), ROWS, 0).slice(4), ['SEMUA', 'Nonaktif']);

// Kode dobel ditolak, kecuali baris itu sendiri yang diedit.
assert.throws(function () { M.validasiCoa_(Object.assign({}, ok, { kode: '1101' }), ROWS, 0); }, /sudah ada/);
assert.strictEqual(M.validasiCoa_(Object.assign({}, ok, { kode: '1101' }), ROWS, 2)[0], "'1101");
assert.throws(function () { M.validasiCoa_(Object.assign({}, ok, { kode: '4101' }), ROWS, 2); }, /sudah ada/);

// Isian salah.
[[{ kode: '' }, /Kode/], [{ kode: 'abc' }, /Kode/], [{ nama: ' ' }, /Deskripsi/], [{ kategori: '' }, /Kategori/],
  [{ saldoNormal: 'X' }, /Saldo normal/], [{ jenis: [] }, /minimal satu/], [{ jenis: ['TAMBANG'] }, /tidak dikenal/]]
  .forEach(function (k) { assert.throws(function () { M.validasiCoa_(Object.assign({}, ok, k[0]), ROWS, 0); }, k[1]); });

// COA klien: kelompok unik dari isi, baris terakhir berisi kode, akun baru hanya di kelompok yang sudah ada.
const ISI = [['Kode', 'Nama', 'Kategori', 'Sub_Kelompok', 'Saldo_Normal', 'Saldo_Awal', 'Saldo_Tahun_Lalu', 'Status', 'Ket'],
  ['1101', 'KAS', 'Aset Lancar', 'Kas & Setara Kas', 'D', 0, 0, 'Aktif', ''],
  ['1102', 'BANK', 'Aset Lancar', 'Kas & Setara Kas', 'D', 0, 0, 'Aktif', ''],
  ['6101', 'BEBAN GAJI', 'Beban Usaha', '', 'D', 0, 0, 'Aktif', ''],
  ['', '', '', '', '', '', '', '', '']];
assert.deepStrictEqual(M.kelompokCoa_(ISI), [{ kategori: 'Aset Lancar', sub: 'Kas & Setara Kas' }, { kategori: 'Beban Usaha', sub: '' }]);
assert.strictEqual(M.barisTerakhirCoa_(ISI), 4);
assert.strictEqual(M.barisTerakhirCoa_(ISI.slice(0, 1)), 1);
const akun = { kode: '1103', nama: 'BANK BCA 2', kategori: 'Aset Lancar', sub: 'Kas & Setara Kas', saldoNormal: 'D' };
assert.deepStrictEqual(M.validasiAkunKlien_(akun, ISI), ["'1103", 'BANK BCA 2', 'Aset Lancar', 'Kas & Setara Kas', 'D', 0, 0, 'Aktif', 'Ditambah dari WebApp']);
assert.throws(function () { M.validasiAkunKlien_(Object.assign({}, akun, { kode: '1101' }), ISI); }, /sudah ada/);
assert.throws(function () { M.validasiAkunKlien_(Object.assign({}, akun, { sub: 'Piutang' }), ISI); }, /kelompok/);
assert.throws(function () { M.validasiAkunKlien_(Object.assign({}, akun, { kategori: 'Beban Baru', sub: '' }), ISI); }, /kelompok/);

console.log('masterCoa.test.js OK');
