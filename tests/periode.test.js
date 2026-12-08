// Jalankan: node tests/periode.test.js
const assert = require('assert');
global.NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const P = require('../src/Periode.js');
const cfg = (o) => Object.fromEntries(Object.entries(o).map(([m, s]) => ['STATUS_BLN_' + m, { nilai: s }]));

// kunci belum ada / isi asing = Draft
assert.strictEqual(P.statusPeriode_({}, 3), 'Draft');
assert.strictEqual(P.statusPeriode_(cfg({ 3: 'locked?' }), 3), 'Draft');
assert.strictEqual(P.statusPeriode_(cfg({ 3: 'Locked' }), 3), 'Locked');

// naik (boleh lompat) siapa saja; turun hanya Super Admin + alasan
assert.strictEqual(P.cekUbahStatus_('Draft', 'Preview', '', false), false);
assert.strictEqual(P.cekUbahStatus_('Draft', 'Locked', '', false), false);
assert.throws(() => P.cekUbahStatus_('Locked', 'Draft', 'koreksi', false), /Hanya Super Admin/);
assert.throws(() => P.cekUbahStatus_('Locked', 'Draft', '  ', true), /Alasan/);
assert.strictEqual(P.cekUbahStatus_('Locked', 'Draft', 'koreksi nota', true), true);
assert.throws(() => P.cekUbahStatus_('Final', 'Final', '', true), /sudah Final/);
assert.throws(() => P.cekUbahStatus_('Draft', 'Selesai', '', true), /harus Draft/);

// penulisan ke bulan Locked ditolak; 0 (di luar tahun buku) diabaikan
const c = cfg({ 2: 'Final', 3: 'Locked' });
P.wajibTerbuka_(c, [1, 2, 0]);
assert.throws(() => P.wajibTerbuka_(c, [4, 3, 3]), /Periode Maret sudah Locked/);

// DRAFT: bulanan = bulan itu belum Final/Locked; tahunan = ada bulan yang belum
assert.strictEqual(P.laporanDraft_(c, 1), true);
assert.strictEqual(P.laporanDraft_(c, 2), false);
assert.strictEqual(P.laporanDraft_(c, 3), false);
assert.strictEqual(P.laporanDraft_(c, 'Tahunan'), true);
assert.strictEqual(P.laporanDraft_(cfg({ 1: 'Final', 2: 'Final', 3: 'Final', 4: 'Final', 5: 'Final', 6: 'Final', 7: 'Final', 8: 'Final',
  9: 'Final', 10: 'Final', 11: 'Locked', 12: 'Final' }), 'Tahunan'), false);

assert.deepStrictEqual(P.rentangBaris_([2, 3, 4, 7, 9, 10]), [[2, 3], [7, 1], [9, 2]]);
assert.deepStrictEqual(P.rentangBaris_([]), []);
console.log('periode.test.js OK');
