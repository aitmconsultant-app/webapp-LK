// Jalankan: node tests/menu.test.js
const assert = require('assert');
const { menuUntuk_ } = require('../src/Menu.js');
const ratakan = m => m.flatMap(x => x.isi || [x]);
const sa = ratakan(menuUntuk_('Super Admin')), st = ratakan(menuUntuk_('Staff'));
assert.deepStrictEqual(sa.map(i => i.id), ['beranda', 'klien', 'input', 'data-dasar', 'laporan', 'tax-plan', 'koreksi-fiskal', 'coa', 'master-barang', 'kelola-user']);
assert.deepStrictEqual(st.map(i => i.id), ['beranda', 'klien', 'input', 'data-dasar', 'laporan', 'tax-plan', 'koreksi-fiskal', 'coa', 'master-barang']);
assert.strictEqual(sa.find(i => i.id === 'coa').label, 'Master COA');
assert.strictEqual(st.find(i => i.id === 'coa').label, 'Daftar COA');
assert.deepStrictEqual(sa.find(i => i.id === 'laporan').panel, ['proses', 'laporan']);
const input = sa.find(i => i.id === 'input');
assert.deepStrictEqual(input.panel, ['input-transaksi', 'upload-dokumen', 'import-excel']);
assert.deepStrictEqual(input.tab, ['Input manual', 'Upload Dokumen', 'Import Excel']);
assert.deepStrictEqual(menuUntuk_('Super Admin').filter(x => x.grup).map(x => x.grup), ['Input', 'Penyesuaian', 'Pengaturan']);
assert.ok(!JSON.stringify(menuUntuk_('Staff')).includes('kelola-user'));
assert.ok(!JSON.stringify(menuUntuk_('Super Admin')).includes('"id":"proses"'));
console.log('menu.test.js OK');

// Setiap id panel di menu harus punya fungsi init di kerangka (panelInit di Index.html).
const fs = require('fs');
const index = fs.readFileSync(__dirname + '/../src/Index.html', 'utf8');
const blok = index.slice(index.indexOf('function panelInit'), index.indexOf('const IKON'));
const kunci = (blok.match(/'([a-z-]+)':/g) || []).map(k => k.slice(1, -2));
sa.forEach(i => i.panel.forEach(id => assert.ok(kunci.includes(id), 'panel tanpa init: ' + id)));
console.log('menu.test.js panelInit OK');
// Staff yang diberi izin edit Master COA melihat menu "Master COA".
assert.strictEqual(ratakan(menuUntuk_('Staff', true)).find(i => i.id === 'coa').label, 'Master COA');
console.log('menu.test.js izin COA OK');
