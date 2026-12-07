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
