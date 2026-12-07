// Jalankan: node tests/laporan.test.js
const assert = require('assert');
const L = require('../src/Laporan.js');

assert.deepStrictEqual(L.validasiPeriode_('Tahunan', 'Dua Kolom'), { periode: 'Tahunan', format: 'Dua Kolom' });
assert.deepStrictEqual(L.validasiPeriode_('3', 'Bulan Ini'), { periode: 3, format: 'Bulan Ini' });
['0', '13', '2.5', '', 'Maret'].forEach((p) => assert.throws(() => L.validasiPeriode_(p, 'Dua Kolom'), /Periode/));
assert.throws(() => L.validasiPeriode_(1, 'bulan ini'), /Format/);

// Tahunan: kolom bulan ini (C) disembunyikan karena sama dengan akumulasi; CALK tampil; neraca tanpa akhir bulan lalu
assert.deepStrictEqual(L.kolomTampil_({ periode: 'Tahunan', format: 'Bulan Ini' }), { arus: { 3: false, 4: true }, neraca: { 5: false }, calk: true });
// Bulanan "Bulan Ini": akumulasi disembunyikan, satu set rumus yang sama; CALK tidak ikut laporan bulanan
assert.deepStrictEqual(L.kolomTampil_({ periode: 3, format: 'Bulan Ini' }), { arus: { 3: true, 4: false }, neraca: { 5: true }, calk: false });
assert.deepStrictEqual(L.kolomTampil_({ periode: 3, format: 'Dua Kolom' }), { arus: { 3: true, 4: true }, neraca: { 5: true }, calk: false });

assert.strictEqual(L.adaIsi_(['', ' ', '']), false);
assert.strictEqual(L.adaIsi_(['', '0']), true);
console.log('laporan.test.js OK');
