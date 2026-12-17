// Jalankan: node tests/beranda.test.js
const assert = require('assert');
global.LAYOUT = require('../src/Transaksi.js').LAYOUT;
const B = require('../src/Beranda.js');

const t = (s) => new Date(s + 'T00:00:00');
const kas = [
  ['KAS-1', t('2026-01-05'), 'KK-001', '1101', '', 'a', 100, '', 'Aktif'],
  ['KAS-2', t('2026-01-05'), 'KK-001', '6101', '', 'a', '', 100, 'Aktif'],   // bukti sama -> dihitung sekali
  ['KAS-3', t('2026-03-09'), 'KK-002', '1101', '', 'b', 5, '', 'Batal'],     // batal tidak dihitung
];
const jm = [
  ['AUTO-202602-PROSES-1', t('2026-02-28'), 'AUTO-PROSES-2026-02', '1151', '', 'x', 1, '', 'Aktif'], // AUTO tidak dihitung
  ['JM-1', t('2026-02-10'), 'kk-001', '1101', '', 'c', 1, '', 'Aktif'],      // no bukti sama dengan KAS tapi tab lain
];
const r = B.ringkasInput_({ KAS: kas, JM: jm });
assert.strictEqual(r.bukti, 2);
assert.strictEqual(r.terakhir.getTime(), t('2026-02-10').getTime());
assert.deepStrictEqual(B.ringkasInput_({}), { bukti: 0, terakhir: null });
console.log('beranda.test.js OK');

// Progress: bulan Final/Locked dihitung; terakhir = bulan berurutan dari Januari yang sudah Final/Locked.
assert.deepStrictEqual(B.progresPeriode_(['Final', 'Locked', 'Draft', 'Final'].concat(Array(8).fill('Draft'))), { final: 3, terakhir: 2 });
assert.deepStrictEqual(B.progresPeriode_(Array(12).fill('Draft')), { final: 0, terakhir: 0 });
// Bulan yang sudah lewat: tahun lalu = 12, tahun ini = bulan sekarang - 1, tahun depan = 0.
assert.strictEqual(B.bulanLewat_(2025, new Date(2026, 11, 18)), 12);
assert.strictEqual(B.bulanLewat_(2026, new Date(2026, 11, 18)), 11);
assert.strictEqual(B.bulanLewat_(2027, new Date(2026, 11, 18)), 0);
// PIC per klien dari daftar user (klien yang masih dipegang).
assert.deepStrictEqual(B.picPerKlien_([{ nama: 'A', klien: ['K1', 'K2'] }, { nama: 'B', klien: ['K3'] }]), { K1: 'A', K2: 'A', K3: 'B' });
console.log('beranda.test.js progres OK');
