// Jalankan: node tests/validasiKlien.test.js
const assert = require('assert');
const { validasiKlien_, profilKeForm_, PROFIL_TAMBAHAN } = require('../src/ProvisionKlien.js');
const KLIEN = [['ID_Klien', 'Nama', 'NPWP', 'Jenis_Usaha', 'Tahun'], ['KLN-1', 'PT A', "012345678901000", 'JASA', 2026]];
const ok = { nama: '  PT  Maju ', npwp: '01.234.567.8-901.001', jenisUsaha: 'dagang', tahun: '2026' };
const gagal = (ubah, pola) => assert.throws(() => validasiKlien_(Object.assign({}, ok, ubah), KLIEN), pola);

assert.deepStrictEqual(validasiKlien_(ok, KLIEN), { nama: 'PT Maju', npwp: '012345678901001', jenis: 'DAGANG', tahun: 2026,
  profil: { nppkp: '', alamat: '', kota: '', telepon: '', klu: '', penandatangan: '', jabatan: 'DIREKTUR', kotaTglTtd: '',
    kodePos: '', bidangUsaha: '', namaKuasa: '', jabatanKuasa: '',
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
// edit klien: baris dirinya sendiri bukan duplikat, klien lain tetap dicek
validasiKlien_(Object.assign({}, ok, { npwp: '012345678901000' }), KLIEN, 'KLN-1');
gagal({ npwp: '012345678901000' }, /sudah terdaftar/);

// PROFIL kolom B baris 1..40 -> form, lalu lolos validasi lagi (bolak-balik konsisten)
const B = new Array(40).fill('');
Object.assign(B, { 1: 'KLN-1', 2: 'PT A', 3: '012345678901000', 5: 'Jl. A', 6: 'Sidoarjo', 7: '031-1', 8: '47111', 9: 'dagang',
  10: '2020-01-05', 11: 2026, 12: 'Budi', 13: 'DIREKTUR', 15: 3, 16: 'Bulan Ini', 17: 0.22, 26: '61234', 27: 'Toko kelontong', 28: 'Ani', 29: 'KUASA' });
const f = profilKeForm_(B);
assert.deepStrictEqual([f.id, f.npwp, f.tahun, f.periode, f.tarif, f.tglPengukuhan, f.jenisUsaha, f.kodePos, f.bidangUsaha, f.namaKuasa],
  ['KLN-1', '012345678901000', '2026', '3', '22', '2020-01-05', 'DAGANG', '61234', 'Toko kelontong', 'Ani']);
const v = validasiKlien_(f, KLIEN, 'KLN-1');
assert.deepStrictEqual([v.profil.periode, v.profil.tarif, v.profil.format, v.profil.kodePos, v.profil.jabatanKuasa], [3, 0.22, 'Bulan Ini', '61234', 'KUASA']);
assert.strictEqual(profilKeForm_(new Array(40).fill('')).tarif, '11');
gagal({ kodePos: '612' }, /Kode pos harus 5 digit/);

// baris PROFIL 27..40 di Apps Script harus sama dengan generator template (Python)
const py = require('child_process').execFileSync('python3', ['-c',
  'import sys,json; sys.path.insert(0,"template"); import build_all_templates as g; print(json.dumps(g.PROFIL_TAMBAHAN))'],
  { cwd: require('path').join(__dirname, '..') }).toString();
assert.deepStrictEqual(PROFIL_TAMBAHAN, JSON.parse(py));
console.log('OK: semua uji validasi lulus');
