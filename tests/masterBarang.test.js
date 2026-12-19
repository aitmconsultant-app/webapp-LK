// Jalankan: node tests/masterBarang.test.js
const assert = require('assert');
global.BARANG_MAX_ROW = 500; // dari Transaksi.js (satu ruang global di Apps Script)
const B = require('../src/MasterBarang.js');

// isi = isi tab master termasuk header. Kolom: A Kode, B Nama, C Satuan, D Qty_Awal, E Harga_Awal, F Nilai_Awal (rumus),
// G Harga_Jual_Standar, H Status, I Jenis_Item (MANUFAKTUR), J Alias_Nota.
const isi = [['Kode_Barang', 'Nama_Barang', 'Satuan', 'Qty_Awal', 'Harga_Awal', 'Nilai_Awal', 'Harga_Jual_Standar', 'Status', 'Jenis_Item'],
  ['BRG-001', 'Beras 5kg', 'sak', 10, 60000, 600000, 70000, 'Aktif', ''],
  ['BRG-002', 'Gula 1kg', 'pcs', 0, 0, 0, '', 'Nonaktif', ''],
  ['', '', '', '', '', '', '', '', '']];

// Baris -> objek untuk browser (baris kosong dilewati, baris = nomor baris sheet).
const daftar = B.barisKeBarang_(isi);
assert.strictEqual(daftar.length, 2);
assert.deepStrictEqual(daftar[0], { baris: 2, kode: 'BRG-001', nama: 'Beras 5kg', satuan: 'sak', qty: 10, harga: 60000, nilai: 600000,
  hargaJual: 70000, aktif: true, jenisItem: '' });
assert.strictEqual(daftar[1].aktif, false);

const dasar = { kode: 'BRG-003', nama: ' Minyak  2L ', satuan: 'btl', qty: '5', harga: '30000', hargaJual: '', status: 'Aktif' };
// Barang baru: nilai kolom A-E, G, H, I (F rumus tidak ditulis).
assert.deepStrictEqual(B.validasiBarang_(dasar, isi, 0, { manufaktur: false, janKunci: false }),
  { kode: 'BRG-003', nama: 'Minyak 2L', satuan: 'btl', qty: 5, harga: 30000, hargaJual: '', status: 'Aktif', jenisItem: '' });
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar, { kode: 'brg-001' }), isi, 0, {}), /sudah ada/);
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar, { kode: '=1+1' }), isi, 0, {}), /Kode barang/);
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar, { nama: '' }), isi, 0, {}), /Nama barang/);
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar, { qty: '-1' }), isi, 0, {}), /Qty awal/);
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar, { hargaJual: 'abc' }), isi, 0, {}), /Harga jual/);
// MANUFAKTUR: Jenis item wajib Bahan baku / Barang jadi.
assert.throws(() => B.validasiBarang_(dasar, isi, 0, { manufaktur: true }), /Jenis item/);
assert.strictEqual(B.validasiBarang_(Object.assign({}, dasar, { jenisItem: 'Barang jadi' }), isi, 0, { manufaktur: true }).jenisItem, 'Barang jadi');
// Edit: kode tidak boleh diganti (dipakai rumus register); Januari Locked = qty & harga awal tidak boleh berubah.
const ubah = Object.assign({}, dasar, { kode: 'BRG-001', kodeLama: 'BRG-001', nama: 'Beras 5 kg', qty: 10, harga: 60000 });
assert.strictEqual(B.validasiBarang_(ubah, isi, 2, { janKunci: true }).nama, 'Beras 5 kg');
assert.throws(() => B.validasiBarang_(Object.assign({}, ubah, { qty: 12 }), isi, 2, { janKunci: true }), /Januari sudah Locked/);
assert.throws(() => B.validasiBarang_(Object.assign({}, ubah, { qty: 0, harga: 0 }), isi, 2, { janKunci: true }), /Januari sudah Locked/);
assert.throws(() => B.validasiBarang_(Object.assign({}, dasar), isi, 0, { janKunci: true }), /Januari sudah Locked/);
assert.strictEqual(B.validasiBarang_(Object.assign({}, dasar, { qty: '', harga: '' }), isi, 0, { janKunci: true }).qty, 0);
assert.throws(() => B.validasiBarang_(Object.assign({}, ubah, { kode: 'BRG-009' }), isi, 2, {}), /Kode barang tidak bisa diubah/);
assert.throws(() => B.validasiBarang_(Object.assign({}, ubah, { kodeLama: 'BRG-002' }), isi, 2, {}), /sudah berubah/);
// Penuh: baris ke-500 sudah terisi = maksimal 499 barang.
const penuh = [isi[0]].concat(Array.from({ length: 499 }, (_, i) => ['K' + i, 'n', 's', 0, 0, 0, '', 'Aktif', '']));
assert.throws(() => B.validasiBarang_(dasar, penuh, 0, {}), /penuh/);

// Upload massal: judul kolom bebas huruf/spasi; baris kosong dilewati; no = nomor baris di file.
const rows = [['Kode', 'Nama Barang', 'Satuan', 'Jenis item', 'Qty awal', 'Harga awal', 'Harga jual standar'],
  ['BRG-010', 'Teh 1kg', 'pcs', 'Bahan baku', 4, 12000, 15000], ['', '', '', '', '', '', ''], ['brg-011', 'Kopi', 'pcs', '', '', '', '']];
const im = B.barisImportBarang_(rows);
assert.strictEqual(im.length, 2);
assert.deepStrictEqual(im[0], { no: 2, kode: 'BRG-010', nama: 'Teh 1kg', satuan: 'pcs', jenisItem: 'Bahan baku', qty: 4, harga: 12000, hargaJual: 15000 });
assert.strictEqual(im[1].no, 4);
assert.throws(() => B.barisImportBarang_([['Foo', 'Bar']]), /Kode, Nama dan Satuan/);
assert.throws(() => B.barisImportBarang_([['Kode', 'Nama', 'Satuan']]), /tidak ada baris/);

// Simpan massal: semua atau tidak sama sekali; kode kembar dengan sheet / sesama daftar ditolak; baris sheet = kosong berurutan.
const m = B.validasiBarangMassal_([{ no: 2, kode: 'BRG-010', nama: 'Teh', satuan: 'pcs', qty: 4, harga: 12000 },
  { no: 3, kode: 'BRG-011', nama: 'Kopi', satuan: 'pcs' }], isi, { manufaktur: false });
assert.deepStrictEqual(m.map(x => x.baris), [4, 5]);
assert.strictEqual(m[1].v.qty, 0);
assert.throws(() => B.validasiBarangMassal_([{ no: 2, kode: 'BRG-001', nama: 'x', satuan: 'pcs' }], isi, {}), /belum ada yang disimpan.*Baris 2 \(BRG-001\).*sudah ada/);
assert.throws(() => B.validasiBarangMassal_([{ kode: 'A1', nama: 'x', satuan: 's' }, { kode: 'a1', nama: 'y', satuan: 's' }], isi, {}), /sudah ada/);
assert.throws(() => B.validasiBarangMassal_([], isi, {}), /Tidak ada barang/);
assert.throws(() => B.validasiBarangMassal_([{ kode: 'A1', nama: 'x', satuan: 's' }], isi, { manufaktur: true }), /Jenis item/);
console.log('masterBarang.test.js OK');
