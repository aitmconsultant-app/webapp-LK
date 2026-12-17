// Jalankan: node tests/menu.test.js
const assert = require('assert');
const { menuUntuk_ } = require('../src/Menu.js');
const ratakan = m => m.flatMap(x => x.isi || [x]);
const sa = ratakan(menuUntuk_('Super Admin')), st = ratakan(menuUntuk_('Staff'));
assert.deepStrictEqual(sa.map(i => i.id), ['beranda', 'klien', 'input', 'laporan', 'koreksi-fiskal', 'coa', 'kelola-user']);
assert.deepStrictEqual(st.map(i => i.id), ['beranda', 'klien', 'input', 'laporan', 'koreksi-fiskal', 'coa']);
assert.strictEqual(sa.find(i => i.id === 'coa').label, 'Master COA');
assert.strictEqual(st.find(i => i.id === 'coa').label, 'Daftar COA');
assert.deepStrictEqual(sa.find(i => i.id === 'laporan').panel, ['proses', 'laporan']);
const input = sa.find(i => i.id === 'input');
assert.deepStrictEqual(input.panel, ['input-transaksi', 'import-excel']);
assert.deepStrictEqual(input.tab, ['Input & Upload Dokumen', 'Import Excel']);
assert.deepStrictEqual(menuUntuk_('Super Admin').filter(x => x.grup).map(x => x.grup), ['Input', 'Penyesuaian', 'Pengaturan']);
assert.ok(!JSON.stringify(menuUntuk_('Staff')).includes('kelola-user'));
assert.ok(!JSON.stringify(menuUntuk_('Super Admin')).includes('"id":"proses"'));
console.log('menu.test.js OK');
