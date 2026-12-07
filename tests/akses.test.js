// Jalankan: node tests/akses.test.js
const assert = require('assert');
const A = require('../src/Keamanan.js');
const USERS = [['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan'],
  ['Staf@Gmail.com', 'Staf A', 'Staff', 'Aktif', 'KLN-1, KLN-2'],
  ['sa@gmail.com', 'Bos', 'Super Admin', 'Aktif', ''],
  ['baru@gmail.com', 'Baru', 'Staff', 'Pending', 'KLN-1']];
const staf = A.cariUser_(USERS, ' staf@gmail.com ');
assert.deepStrictEqual(staf, { email: 'staf@gmail.com', nama: 'Staf A', role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-2'] });
assert.strictEqual(A.cariUser_(USERS, 'asing@gmail.com'), null);

// wajibAkses: staf hanya klien yang dicentang, Super Admin semua, Pending/Nonaktif tidak ada.
assert.strictEqual(A.bolehKlien_(staf, 'KLN-1'), true);
assert.strictEqual(A.bolehKlien_(staf, 'KLN-3'), false);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'sa@gmail.com'), 'KLN-3'), true);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'baru@gmail.com'), 'KLN-1'), false);
assert.strictEqual(A.bolehKlien_(null, 'KLN-1'), false);

// validasi input Kelola User (data dari browser tidak dipercaya)
const valid = ['KLN-1', 'KLN-2'];
assert.deepStrictEqual(A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-1'] }, valid), { role: 'Staff', status: 'Aktif', klien: ['KLN-1'] });
assert.deepStrictEqual(A.validasiUser_({ role: 'Super Admin', status: 'Aktif', klien: ['KLN-1'] }, valid).klien, []);
assert.throws(() => A.validasiUser_({ role: 'Admin', status: 'Aktif' }, valid), /Role harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Hapus' }, valid), /Status harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-9'] }, valid), /tidak dikenal: KLN-9/);

// izin Drive & selisih bagikan/cabut
const KLIEN = [['KLN-1', 'PT A', '', '', 2026, 'SS1', 'FOLDER1'], ['KLN-2', 'PT B', '', '', 2026, 'SS2', 'FOLDER2'], ['KLN-3', 'PT C', '', '', 2026, 'SS3', '']];
const ids = { root: 'ROOT', master: 'MA' };
const kunci = (l) => l.map((a) => a.id + '|' + a.peran);
assert.deepStrictEqual(kunci(A.aksesSeharusnya_(staf, KLIEN, ids)), ['MA|lihat', 'FOLDER1|edit', 'FOLDER2|edit']);
assert.deepStrictEqual(kunci(A.aksesSeharusnya_({ role: 'Super Admin', status: 'Aktif', klien: [] }, KLIEN, ids)), ['ROOT|edit']);
assert.deepStrictEqual(A.aksesSeharusnya_({ role: 'Staff', status: 'Nonaktif', klien: ['KLN-1'] }, KLIEN, ids), []);
assert.deepStrictEqual(A.aksesSeharusnya_(null, KLIEN, ids), []);
const lama = A.aksesSeharusnya_(staf, KLIEN, ids);
let d = A.selisihAkses_(lama, A.aksesSeharusnya_(Object.assign({}, staf, { klien: ['KLN-2', 'KLN-3'] }), KLIEN, ids));
assert.deepStrictEqual([kunci(d.cabut), kunci(d.beri)], [['FOLDER1|edit'], []]); // KLN-3 tanpa folder: dilewati
d = A.selisihAkses_(lama, []); // nonaktifkan: semua dicabut
assert.deepStrictEqual(kunci(d.cabut), ['MA|lihat', 'FOLDER1|edit', 'FOLDER2|edit']);
d = A.selisihAkses_(lama, A.aksesSeharusnya_({ role: 'Super Admin', status: 'Aktif', klien: [] }, KLIEN, ids));
assert.deepStrictEqual([d.cabut.length, kunci(d.beri)], [3, ['ROOT|edit']]);
console.log('akses.test.js: semua lulus');
