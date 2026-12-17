// Jalankan: node tests/dataDasar.test.js
const assert = require('assert');
global.jurnalPenyesuaian_ = require('../src/Proses.js').jurnalPenyesuaian_;
const D = require('../src/DataDasar.js');

const AKUN = new Set(['2240', '2241', '7793', '1171', '7701']);
const opsi = { tahun: 2026, akun: AKUN };

// barisKeAset_: header dilewati, baris tanpa Nama_Aset dilewati, tanggal Date -> yyyy-mm-dd, nomor baris sheet benar.
const asetIsi = [['No', 'Kelompok_Aset', 'Kode_Aset', 'Kode_Akum', 'Kode_Beban', 'Nama_Aset', 'Tgl_Perolehan', 'Tarif_Tahunan', 'Harga_Perolehan', 'Akum_Peny_Awal'],
  [1, 'Inventaris Kantor', 'AT-001', '2241', '7793', 'Laptop', new Date(2025, 0, 1), 0.25, 24000000, 6000000],
  ['', '', '', '', '', '', '', '', '', ''],
  [3, 'Kendaraan', '', 2231, 7792, 'Mobil', '2026-04-30', 0.125, 180000000, 0]];
const aset = D.barisKeAset_(asetIsi);
assert.deepStrictEqual(aset.map((a) => [a.baris, a.nama, a.tgl, a.akum]), [[2, 'Laptop', '2025-01-01', '2241'], [4, 'Mobil', '2026-04-30', '2231']]);

// validasiAset_: tarif persen -> desimal, akun wajib ada di COA klien, tanggal tidak boleh setelah tahun buku.
const baik = { kelompok: ' Inventaris Kantor ', kode: 'AT-009', akum: '2241', beban: '7793', nama: ' Rak  Gudang ', tgl: '2026-07-10', tarifPersen: '25', harga: '8400000', akumAwal: '' };
assert.deepStrictEqual(D.validasiAset_(baik, opsi), { kelompok: 'Inventaris Kantor', kode: 'AT-009', akum: '2241', beban: '7793', nama: 'Rak Gudang',
  tgl: '2026-07-10', tarif: 0.25, harga: 8400000, akumAwal: 0 });
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { akum: '9999' }), opsi), /9999.*COA/);
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { tgl: '2027-01-01' }), opsi), /tahun buku/);
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { tgl: '2026-02-30' }), opsi), /Tgl perolehan/);
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { tarifPersen: '0' }), opsi), /Tarif/);
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { akumAwal: '9000000' }), opsi), /Akumulasi/);
assert.throws(() => D.validasiAset_(Object.assign({}, baik, { nama: '' }), opsi), /Nama aset/);

// bulanBerubah_: hanya bulan yang jurnal penyesuaiannya berubah. Tgl perolehan Jan -> Jul: Jan-Jun berubah (Jul dst sama).
const a1 = { baris: 9, nama: 'Rak', akum: '2241', beban: '7793', tgl: '2026-01-10', tarif: 0.25, harga: 1200000, akumAwal: 0 };
const a2 = Object.assign({}, a1, { tgl: '2026-07-10' });
assert.deepStrictEqual(D.bulanBerubah_(2026, [a1], [a2], [], []), [1, 2, 3, 4, 5, 6]);
assert.deepStrictEqual(D.bulanBerubah_(2026, [], [a2], [], []), [7, 8, 9, 10, 11, 12]);
assert.deepStrictEqual(D.bulanBerubah_(2026, [a1], [Object.assign({}, a1, { nama: 'Rak besi' })], [], []), []);

// Jadwal penyesuaian.
const jIsi = [['Jenis', 'Uraian', 'Akun_Debet', 'Akun_Kredit', 'Bulan_Mulai', 'Jumlah_Bulan', 'Nilai_Total', 'Status'],
  ['Amortisasi', 'Sewa gudang', '7701', '1171', new Date(2026, 2, 1), 12, 12000000, 'Aktif']];
const jadwal = D.barisKeJadwal_(jIsi);
assert.deepStrictEqual(jadwal[0], { baris: 2, jenis: 'Amortisasi', uraian: 'Sewa gudang', debet: '7701', kredit: '1171', mulai: '2026-03-01',
  jumlahBulan: 12, nilai: 12000000, status: 'Aktif' });
const jb = D.validasiJadwal_({ jenis: 'Amortisasi', uraian: 'Sewa', debet: '7701', kredit: '1171', mulai: '2026-03', jumlahBulan: '12', nilai: '12000000', status: 'Aktif' }, opsi);
assert.strictEqual(jb.mulai, '2026-03-01');
assert.throws(() => D.validasiJadwal_(Object.assign({}, jb, { mulai: '2026-03', jumlahBulan: '1.5' }), opsi), /Jumlah bulan/);
assert.throws(() => D.validasiJadwal_(Object.assign({}, jb, { mulai: '2026-03', debet: '1171' }), opsi), /tidak boleh sama/);
assert.deepStrictEqual(D.bulanBerubah_(2026, [], [], [Object.assign({ baris: 2 }, jb)], [Object.assign({ baris: 2 }, jb, { status: 'Nonaktif' })]),
  [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

// validasiSaldoAwal_: hanya yang berubah; kode tak dikenal / angka salah ditolak.
const coaIsi = [['Kode', 'Nama', 'Kategori', 'Sub', 'SN', 'Saldo_Awal'], ['1101', 'Kas', 'Aset', '', 'D', 15000000], ['2240', 'Inventaris', 'Aset', '', 'D', '']];
assert.deepStrictEqual(D.validasiSaldoAwal_([{ kode: '1101', saldo: '15000000' }, { kode: '2240', saldo: '24000000' }], coaIsi),
  [{ baris: 3, kode: '2240', lama: 0, baru: 24000000 }]);
assert.throws(() => D.validasiSaldoAwal_([{ kode: '9999', saldo: '1' }], coaIsi), /9999/);
assert.throws(() => D.validasiSaldoAwal_([{ kode: '1101', saldo: 'abc' }], coaIsi), /angka/);

console.log('dataDasar.test.js OK');
