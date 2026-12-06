// Jalankan: node tests/validasiKlien.test.js
const assert = require('assert');
const { validasiKlien_ } = require('../src/ProvisionKlien.js');
const KLIEN = [['ID_Klien', 'Nama', 'NPWP', 'Jenis_Usaha', 'Tahun'], ['KLN-1', 'PT A', "012345678901000", 'JASA', 2026]];
const ok = { nama: '  PT  Maju ', npwp: '01.234.567.8-901.001', jenisUsaha: 'dagang', tahun: '2026' };
const gagal = (ubah, pola) => assert.throws(() => validasiKlien_(Object.assign({}, ok, ubah), KLIEN), pola);

assert.deepStrictEqual(validasiKlien_(ok, KLIEN), { nama: 'PT Maju', npwp: '012345678901001', jenis: 'DAGANG', tahun: 2026,
  profil: { nppkp: '', alamat: '', kota: '', telepon: '', klu: '', penandatangan: '', jabatan: 'DIREKTUR', kotaTglTtd: '',
    tglPengukuhan: '', periode: 'Tahunan', format: 'Dua Kolom', tarif: 0.11 } });
const p = validasiKlien_(Object.assign({}, ok, { alamat: ' Jl.  Raya 1 ', telepon: '(031) 555-1234', klu: '47111', jabatan: 'komisaris',
  tglPengukuhan: '2020-02-29', periode: '3', format: 'Bulan Ini', tarif: '22' }), KLIEN).profil;
assert.deepStrictEqual([p.alamat, p.jabatan, p.periode, p.format, p.tarif], ['Jl. Raya 1', 'KOMISARIS', 3, 'Bulan Ini', 0.22]);
assert.strictEqual(validasiKlien_(Object.assign({}, ok, { tarif: '0,5' }), KLIEN).profil.tarif, 0.005);
gagal({ klu: '4711' }, /KLU harus 5 digit/);
gagal({ telepon: '0812abc' }, /No. telepon/);
gagal({ tglPengukuhan: '2021-02-29' }, /pengukuhan tidak valid/);
gagal({ periode: '13' }, /Periode laporan/);
gagal({ format: 'Tiga Kolom' }, /Format laporan/);
gagal({ tarif: '150' }, /Tarif PPh Badan/);
gagal({ tarif: '-1' }, /Tarif PPh Badan/);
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
