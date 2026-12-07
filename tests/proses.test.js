// Jalankan: node tests/proses.test.js
const assert = require('assert');
const P = require('../src/Proses.js');

const seimbang = (j) => assert.strictEqual(j.reduce((t, x) => t + x.debet - x.kredit, 0), 0);
const akun = (j, kode, sisi) => j.filter((x) => x.akun === kode).reduce((t, x) => t + x[sisi], 0);

// rata-rata tertimbang per bulan: (100 x 1.000 + 50 x 1.300) / 150 = 1.100 -> keluar 120 = 132.000
const stok = P.hitungStokBulan_({ A: { qty: 100, nilai: 100000 } },
  [{ kode: 'A', qty: 50, dpp: 65000 }, { kode: 'B', qty: 3, dpp: 1000 }],
  [{ kode: 'A', qty: 120 }, { kode: 'B', qty: 3 }]);
assert.deepStrictEqual(stok.find((x) => x.kode === 'A'), { kode: 'A', qtyAwal: 100, nilaiAwal: 100000, qtyMasuk: 50, nilaiMasuk: 65000,
  qtyKeluar: 120, qtyAkhir: 30, hpp: 132000, nilaiAkhir: 33000, rata: 1100 });
// stok habis: seluruh nilai jadi HPP (tidak ada sisa pembulatan tanpa barang)
assert.strictEqual(stok.find((x) => x.kode === 'B').hpp, 1000);
assert.strictEqual(stok.find((x) => x.kode === 'B').nilaiAkhir, 0);
assert.throws(() => P.hitungStokBulan_({}, [], [{ kode: 'C', qty: 1 }]), /Stok minus.*C/);
// barang tanpa saldo & mutasi tidak ditulis
assert.strictEqual(P.hitungStokBulan_({ D: { qty: 0, nilai: 0 } }, [], []).length, 0);

// jurnal register + HPP seimbang, cara bayar menentukan akun lawan
const beli = [{ dpp: 65000, ppn: 7150, pph22: 0, cara: 'Kredit' }, { dpp: 1000, ppn: 110, pph22: 25, cara: 'Kas' }];
const jual = [{ dpp: 200000, ppn: 22000, pph22: 3000, cara: 'Bank' }];
const j = P.jurnalProses_(3, 2026, beli, jual, stok);
seimbang(j);
assert.strictEqual(akun(j, '1151', 'debet'), 66000);
assert.strictEqual(akun(j, '1151', 'kredit'), 133000); // HPP
assert.strictEqual(akun(j, '5511', 'debet'), 133000);
assert.strictEqual(akun(j, '3331', 'kredit'), 72150);
assert.strictEqual(akun(j, '1101', 'kredit'), 1135);
assert.strictEqual(akun(j, '1111', 'debet'), 219000);
assert.strictEqual(akun(j, '1147', 'debet'), 3025);
assert.strictEqual(akun(j, '5501', 'kredit'), 200000);
assert.strictEqual(akun(j, '3394', 'kredit'), 22000);
assert.ok(j.every((x) => /Maret 2026/.test(x.uraian)));
assert.deepStrictEqual(P.jurnalProses_(1, 2026, [], [], []), []);

// penyusutan tiap bulan, mulai bulan perolehan, berhenti saat nilai buku habis
const aset = [
  { baris: 2, nama: 'Mobil', akum: '2231', beban: '7792', tgl: '2026-03-10', tarif: 0.125, harga: 240000000, akumAwal: 0 },
  { baris: 3, nama: 'Laptop', akum: '2241', beban: '7793', tgl: '2023-01-01', tarif: 0.25, harga: 12000000, akumAwal: 11000000 },
  { baris: 4, nama: 'Tanah', akum: '', beban: '', tgl: '2020-01-01', tarif: 0, harga: 500000000, akumAwal: 0 }
];
const peny = (m) => P.jurnalPenyesuaian_(m, 2026, aset, []);
assert.strictEqual(akun(peny(2), '7792', 'debet'), 0);
assert.strictEqual(akun(peny(3), '7792', 'debet'), 2500000);
assert.strictEqual(akun(peny(1), '7793', 'debet'), 250000);
assert.strictEqual(akun(peny(4), '7793', 'debet'), 250000);
assert.strictEqual(akun(peny(5), '7793', 'debet'), 0); // sisa nilai buku 1jt habis di April
let total = 0;
for (let m = 1; m <= 12; m++) { const x = peny(m); seimbang(x); total += akun(x, '7792', 'debet'); }
assert.strictEqual(total, 2500000 * 10); // Maret-Desember = 10 jurnal bulanan, bukan sekaligus Desember
assert.throws(() => P.jurnalPenyesuaian_(5, 2026, [{ baris: 9, nama: 'X', akum: '', beban: '7793', tgl: '2026-01-01', tarif: 0.25, harga: 1200, akumAwal: 0 }], []),
  /baris 9.*Kode_Akum/);

// amortisasi sewa dibayar di muka dari tahun lalu (Okt 2025, 12 bulan) & akrual rutin; sisa pembulatan di bulan terakhir
const jadwal = [
  { baris: 2, jenis: 'Amortisasi', uraian: 'Sewa gudang', debet: '7729', kredit: '1143', mulai: '2025-10-01', jumlahBulan: 12, nilai: 1000000, status: 'Aktif' },
  { baris: 3, jenis: 'Akrual', uraian: 'Listrik', debet: '7731', kredit: '3344', mulai: '2026-01-15', jumlahBulan: 12, nilai: 1200000, status: '' },
  { baris: 4, jenis: 'Akrual', uraian: 'Off', debet: '7731', kredit: '3344', mulai: '2026-01-15', jumlahBulan: 12, nilai: 999, status: 'Nonaktif' }
];
const adj = (m) => P.jurnalPenyesuaian_(m, 2026, [], jadwal);
assert.strictEqual(akun(adj(1), '7729', 'debet'), 83333);
assert.strictEqual(akun(adj(9), '7729', 'debet'), 83337); // bulan ke-12: 1.000.000 - 11 x 83.333
assert.strictEqual(akun(adj(10), '7729', 'debet'), 0);
assert.strictEqual(akun(adj(6), '3344', 'kredit'), 100000);
assert.throws(() => P.jurnalPenyesuaian_(1, 2026, [], [Object.assign({}, jadwal[0], { jumlahBulan: 0 })]), /Jumlah_Bulan/);

// slot JM: pakai ulang baris bukti lama + baris kosong, sisanya di bawah; baris manual tidak bergeser
const isi = [['T1', '', 'KK-1'], ['A1', '', 'AUTO-ADJ-2026-03'], ['', '', ''], ['A2', '', 'AUTO-ADJ-2026-03'], ['T2', '', 'KK-2']];
assert.deepStrictEqual(P.rencanaSlot_(isi, 'AUTO-ADJ-2026-03', 4, 3000), { tulis: [3, 4, 5, 7], kosongkan: [] });
assert.deepStrictEqual(P.rencanaSlot_(isi, 'AUTO-ADJ-2026-03', 1, 3000), { tulis: [3], kosongkan: [5] });
assert.deepStrictEqual(P.rencanaSlot_(isi, 'AUTO-ADJ-2026-03', 0, 3000), { tulis: [], kosongkan: [3, 5] });
assert.throws(() => P.rencanaSlot_(isi, 'X', 3, 7), /penuh/);

// sidik sama = hasil sama (status "Sudah diproses"), beda bila input berubah
assert.strictEqual(P.sidik_({ jurnal: j, stok }), P.sidik_({ jurnal: P.jurnalProses_(3, 2026, beli, jual, stok), stok }));
assert.notStrictEqual(P.sidik_({ jurnal: j, stok }), P.sidik_({ jurnal: P.jurnalProses_(3, 2026, beli.slice(1), jual, stok), stok }));

assert.strictEqual(P.bulanDari_('2026-02-28', 2026), 2);
assert.strictEqual(P.bulanDari_('2025-02-28', 2026), 0);
assert.strictEqual(P.akhirBulan_(2028, 2), '2028-02-29');
assert.deepStrictEqual(P.saldoAkhirStok_([[2, 'A', '', '', 0, 0, 0, 0, 0, 0, 5, 500], [3, 'A', '', '', 0, 0, 0, 0, 0, 0, 1, 1]], 2), { A: { qty: 5, nilai: 500 } });

console.log('proses.test.js OK');
