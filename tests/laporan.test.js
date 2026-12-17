// Jalankan: node tests/laporan.test.js
const assert = require('assert');
const L = require('../src/Laporan.js');

assert.deepStrictEqual(L.validasiPeriode_('Tahunan', 'Dua Kolom'), { periode: 'Tahunan', format: 'Dua Kolom' });
assert.deepStrictEqual(L.validasiPeriode_('3', 'Bulan Ini'), { periode: 3, format: 'Bulan Ini' });
['0', '13', '2.5', '', 'Maret'].forEach((p) => assert.throws(() => L.validasiPeriode_(p, 'Dua Kolom'), /Periode/));
assert.throws(() => L.validasiPeriode_(1, 'bulan ini'), /Format/);

// Tahunan: kolom bulan ini (C) disembunyikan karena sama dengan akumulasi; CALK tampil; neraca tanpa akhir bulan lalu
assert.deepStrictEqual(L.kolomTampil_({ periode: 'Tahunan', format: 'Bulan Ini' }), { arus: { 3: false, 4: true }, neraca: { 5: false }, calk: true });
// Bulanan "Bulan Ini": akumulasi disembunyikan, satu set rumus yang sama; CALK tidak ikut laporan bulanan
assert.deepStrictEqual(L.kolomTampil_({ periode: 3, format: 'Bulan Ini' }), { arus: { 3: true, 4: false }, neraca: { 5: true }, calk: false });
assert.deepStrictEqual(L.kolomTampil_({ periode: 3, format: 'Dua Kolom' }), { arus: { 3: true, 4: true }, neraca: { 5: true }, calk: false });

assert.strictEqual(L.adaIsi_(['', ' ', '']), false);
assert.strictEqual(L.adaIsi_(['', '0']), true);
assert.strictEqual(L.namaFileExport_('PT Dummy Dagang', 2026, { periode: 3, format: 'Dua Kolom' }), 'PT-Dummy-Dagang_LapKeu_2026-03_DuaKolom.xlsx');
assert.strictEqual(L.namaFileExport_(' CV. Maju/Jaya ', 2026, { periode: 12, format: 'Bulan Ini' }), 'CV-Maju-Jaya_LapKeu_2026-12_BulanIni.xlsx');
assert.strictEqual(L.namaFileExport_('PT A', 2026, { periode: 'Tahunan', format: 'Dua Kolom' }), 'PT-A_LapKeu_2026-Tahunan_DuaKolom.xlsx');
assert.strictEqual(L.namaFileExport_('PT A', 2026, { periode: 3, format: 'Bulan Ini' }, 'pdf'), 'PT-A_LapKeu_2026-03_BulanIni.pdf');
assert.strictEqual(L.namaFileExport_('PT A', 2026, { periode: 3, format: 'Bulan Ini' }, 'pdf', true), 'PT-A_LapKeu_2026-03_BulanIni_DRAFT.pdf');
global.TANDA_DRAFT = '[DRAFT] ';
assert.deepStrictEqual(L.judulDraft_(['PT A', 'LAPORAN LABA RUGI', 'Bulan Maret 2026']), ['PT A', '[DRAFT] LAPORAN LABA RUGI', 'Bulan Maret 2026']);
assert.deepStrictEqual(L.judulDraft_(['Daftar Aset Tetap']), ['[DRAFT] Daftar Aset Tetap']);
console.log('laporan.test.js OK');

// --- kunci per klien: klien lain tidak menunggu, klien yang sama ditolak bila masih dipegang
let jam = 0, isi = {}, uuid = 0;
global.CacheService = { getScriptCache: () => ({ get: (k) => isi[k] || null, put: (k, v) => { isi[k] = v; }, remove: (k) => { delete isi[k]; } }) };
global.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) };
global.Utilities = { getUuid: () => 'u' + (++uuid), sleep: (ms) => { jam += ms; } };
const asliNow = Date.now; Date.now = () => jam;
assert.strictEqual(L.denganKunciKlien_('K1', () => L.denganKunciKlien_('K2', () => 'ok')), 'ok');
assert.deepStrictEqual(isi, {}); // tanda dilepas sesudah selesai, juga untuk klien yang berbeda
assert.throws(() => L.denganKunciKlien_('K1', () => L.denganKunciKlien_('K1', () => 'x')), /sedang dibuka orang lain/);
assert.deepStrictEqual(isi, {});
Date.now = asliNow;
console.log('laporan.test.js kunci OK');

// pilihanPembanding_: NPWP sama (abaikan titik/strip), tahun lebih awal, hanya klien yang boleh dibuka, urut tahun terdekat.
const KR = [['KL-1', 'Mentari', "'01.234.567.8-901.000", 'DAGANG', 2026], ['KL-2', 'Mentari', '012345678901000', 'DAGANG', 2025],
  ['KL-3', 'Mentari', '01.234.567.8-901.000', 'DAGANG', 2023], ['KL-4', 'Lain', '99.999.999.9-999.000', 'DAGANG', 2024],
  ['KL-5', 'Mentari', '01.234.567.8-901.000', 'DAGANG', 2027], ['KL-6', 'Mentari', '01.234.567.8-901.000', 'DAGANG', 2024]];
assert.deepStrictEqual(L.pilihanPembanding_(KR, 'KL-1', function (id) { return id !== 'KL-6'; }), [{ id: 'KL-2', tahun: 2025 }, { id: 'KL-3', tahun: 2023 }]);
assert.deepStrictEqual(L.pilihanPembanding_(KR, 'KL-9', function () { return true; }), []);

// ringkasLR_: baris 6+ (indeks 5), kunci kode|URAIAN, nilai kolom D (akumulasi).
const LR = [['PT'], ['LAPORAN LABA RUGI'], ['2025'], [], ['Kode', 'Uraian', 'Bulan_Ini', 'Akumulasi'],
  ['5501', 'Hasil Penjualan', 10, 1200], ['', 'PENJUALAN BERSIH', 10, 1000], ['', '', '', ''], ['', 'LABA KOTOR', '', '']];
assert.deepStrictEqual(L.ringkasLR_(LR), { '5501|HASIL PENJUALAN': 1200, '|PENJUALAN BERSIH': 1000, '|LABA KOTOR': 0 });
console.log('pembanding OK');
