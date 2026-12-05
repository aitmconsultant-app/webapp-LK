// Jalankan: node tests/validasiKlien.test.js
const assert = require('assert');
const { validasiKlien_ } = require('../src/ProvisionKlien.js');
const KLIEN = [['ID_Klien', 'Nama', 'NPWP', 'Jenis_Usaha', 'Tahun'], ['KLN-1', 'PT A', "012345678901000", 'JASA', 2026]];
const ok = { nama: '  PT  Maju ', npwp: '01.234.567.8-901.001', jenisUsaha: 'dagang', tahun: '2026' };
const gagal = (ubah, pola) => assert.throws(() => validasiKlien_(Object.assign({}, ok, ubah), KLIEN), pola);

assert.deepStrictEqual(validasiKlien_(ok, KLIEN), { nama: 'PT Maju', npwp: '012345678901001', jenis: 'DAGANG', tahun: 2026 });
assert.strictEqual(validasiKlien_(Object.assign({}, ok, { npwp: '1234567890123456' }), KLIEN).npwp.length, 16);
gagal({ nama: '   ' }, /Nama klien wajib/);
gagal({ nama: 'A/B' }, /tidak boleh mengandung/);
gagal({ npwp: '' }, /NPWP wajib/);
gagal({ npwp: '12345678901234A' }, /hanya boleh berisi angka/);
gagal({ npwp: '12345678901234' }, /15 atau 16 digit.*14/);
gagal({ npwp: '12345678901234567' }, /15 atau 16 digit/);
gagal({ jenisUsaha: 'KULINER' }, /Jenis usaha wajib dipilih/);
gagal({ tahun: '26' }, /4 digit/);
gagal({ npwp: '01.234.567.8-901.000', tahun: '2026' }, /sudah terdaftar/);
validasiKlien_(Object.assign({}, ok, { npwp: '012345678901000', tahun: '2027' }), KLIEN); // NPWP sama, tahun beda = boleh
console.log('OK: semua uji validasi lulus');
