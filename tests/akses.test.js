// Jalankan: node tests/akses.test.js
const assert = require('assert');
const A = require('../src/Keamanan.js');
const KUNCI = new Date(2026, 11, 7, 17, 0);
const USERS = [['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan', 'PIN_Hash', 'Gagal_Login', 'Terkunci_Sampai'],
  ['Staf@Gmail.com', 'Staf A', 'Staff', 'Aktif', 'KLN-1, KLN-2', 'garam:hash', 2, ''],
  ['sa@gmail.com', 'Bos', 'Super Admin', 'Aktif', '', '', '', ''],
  ['lama@gmail.com', 'Lama', 'Staff', 'Nonaktif', 'KLN-1', '', 0, KUNCI]];
const staf = A.cariUser_(USERS, ' staf@gmail.com ');
assert.deepStrictEqual(staf, { email: 'staf@gmail.com', nama: 'Staf A', role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-2'],
  pinHash: 'garam:hash', gagal: 2, kunciSampai: 0, baris: 2 });
assert.strictEqual(A.cariUser_(USERS, 'lama@gmail.com').kunciSampai, KUNCI.getTime());
assert.strictEqual(A.cariUser_(USERS, 'asing@gmail.com'), null);

// wajibAkses: staf hanya klien yang dicentang, Super Admin semua, Nonaktif tidak ada.
assert.strictEqual(A.bolehKlien_(staf, 'KLN-1'), true);
assert.strictEqual(A.bolehKlien_(staf, 'KLN-3'), false);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'sa@gmail.com'), 'KLN-3'), true);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'lama@gmail.com'), 'KLN-1'), false);
assert.strictEqual(A.bolehKlien_(null, 'KLN-1'), false);

// login: pesan sama untuk email asing / nonaktif / PIN salah; dikunci setelah 5x salah; benar = reset hitungan.
const t = 1e12, SALAH = /Email atau PIN salah/;
assert.match(A.nilaiLogin_(null, false, t).pesan, SALAH);
assert.deepStrictEqual(A.nilaiLogin_(A.cariUser_(USERS, 'lama@gmail.com'), true, t), { ok: false, ubah: false, pesan: 'Email atau PIN salah.' });
let r = A.nilaiLogin_(staf, false, t);
assert.deepStrictEqual([r.ok, r.ubah, r.gagal, r.kunciSampai], [false, true, 3, 0]);
assert.match(r.pesan, SALAH);
r = A.nilaiLogin_(Object.assign({}, staf, { gagal: 4 }), false, t);
assert.deepStrictEqual([r.ok, r.gagal, r.kunciSampai], [false, 0, t + 15 * 60000]);
assert.match(r.pesan, /dikunci 15 menit/);
r = A.nilaiLogin_(Object.assign({}, staf, { kunciSampai: t + 60000 }), true, t); // PIN benar pun ditolak saat terkunci
assert.deepStrictEqual([r.ok, r.ubah], [false, false]);
assert.match(r.pesan, /1 menit lagi/);
assert.deepStrictEqual(A.nilaiLogin_(staf, true, t), { ok: true, ubah: true, gagal: 0, kunciSampai: 0 });
assert.strictEqual(A.nilaiLogin_(Object.assign({}, staf, { gagal: 0 }), true, t).ubah, false);
assert.strictEqual(A.nilaiLogin_(Object.assign({}, staf, { gagal: 0, kunciSampai: t - 1 }), true, t).ok, true); // kunci kedaluwarsa

// validasi input Kelola User (data dari browser tidak dipercaya)
assert.strictEqual(A.validasiEmail_(' Staf.Baru@Gmail.COM '), 'staf.baru@gmail.com');
['', 'staf', 'a@b', 'a b@c.com', 'a@b.com,c@d.com'].forEach((e) => assert.throws(() => A.validasiEmail_(e), /Format email/));
const valid = ['KLN-1', 'KLN-2'];
assert.deepStrictEqual(A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-1'] }, valid), { role: 'Staff', status: 'Aktif', klien: ['KLN-1'] });
assert.deepStrictEqual(A.validasiUser_({ role: 'Super Admin', status: 'Aktif', klien: ['KLN-1'] }, valid).klien, []);
assert.throws(() => A.validasiUser_({ role: 'Admin', status: 'Aktif' }, valid), /Role harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Pending' }, valid), /Status harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-9'] }, valid), /tidak dikenal: KLN-9/);
console.log('akses.test.js: semua lulus');
