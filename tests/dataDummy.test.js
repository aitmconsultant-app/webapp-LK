// Jalankan: node tests/dataDummy.test.js — memutar data dummy Jan-Des lewat logika Proses.js, cek Januari & cetak angka tahunan.
const assert = require('assert');
const P = require('../src/Proses.js');
const { transaksiDummy_ } = require('../src/DataDummy.js');

const tx = transaksiDummy_('__BARU__', 'BRG-001', 'BRG-002');
const kode = (b) => b.kodeBarang === '__BARU__' ? (b.namaBaru.startsWith('Beras') ? 'BRG-001' : 'BRG-002') : b.kodeBarang;
const saldo = {}, tambah = (a, v) => { saldo[a] = Math.round(((saldo[a] || 0) + v) * 100) / 100; };
let awal = {};
const perBulan = [];
for (let m = 1; m <= 12; m++) {
  const isi = tx.filter((t) => P.bulanDari_(t.tanggal, 2026) === m);
  const baris = (s) => isi.filter((t) => t.sheet === s).flatMap((t) => t.baris.map((b) =>
    ({ kode: kode(b), qty: b.qty, dpp: b.qty * b.harga, ppn: b.ppn, pph22: 0, cara: t.caraBayar })));
  const beli = baris('REGISTER_BELI'), jual = baris('REGISTER_JUAL');
  const stok = P.hitungStokBulan_(awal, beli, jual); // lempar error bila stok minus
  awal = Object.fromEntries(stok.map((x) => [x.kode, { qty: x.qtyAkhir, nilai: x.nilaiAkhir }]));
  isi.filter((t) => t.baris[0].akun).forEach((t) => t.baris.forEach((b) => tambah(b.akun, (+b.debet || 0) - (+b.kredit || 0))));
  P.jurnalProses_(m, 2026, beli, jual, stok).forEach((j) => tambah(j.akun, j.debet - j.kredit));
  assert.ok(saldo['1101'] >= 0 && saldo['1111'] >= 0, 'kas/bank minus di bulan ' + m);
  perBulan.push({ ...saldo });
}
const jan = perBulan[0], lr = (s) => -(s['5501'] || 0) + (s['5511'] || 0);
assert.strictEqual(-jan['5501'], 63950000);
assert.strictEqual(jan['5511'], 46064286); // HPP dibulatkan rupiah di Proses.js
assert.strictEqual(jan['1101'], 10585000);
assert.strictEqual(jan['1111'], 169974500);
assert.strictEqual(jan['1130'], 23587500);
assert.strictEqual(-jan['3331'], 13764000);
assert.strictEqual(Object.values(saldo).reduce((a, b) => a + b, 0).toFixed(2), '0.00'); // buku seimbang

const beban = Object.keys(saldo).filter((a) => a[0] === '6' || a[0] === '7').reduce((t, a) => t + saldo[a], 0);
const lsp = -saldo['5501'] - saldo['5511'] - beban - saldo['8801'];
console.log(JSON.stringify({ bukti: tx.length, penjualan: -saldo['5501'], hpp: saldo['5511'], bebanUsaha: beban,
  pendapatanLain: -saldo['8801'], labaSebelumPajak: Math.round(lsp * 100) / 100, kas: saldo['1101'], bank: saldo['1111'],
  piutang: saldo['1130'], ppnMasukan: saldo['1152'], persediaan: saldo['1151'], hutang: -saldo['3331'], ppnKeluaran: -saldo['3394'],
  ayatSilang: saldo['1109'] || 0, stokAkhir: awal }, null, 1));
// Angka harapan Tahunan 2026 (sebelum PPh badan) — cocokkan dengan Laporan Tahunan di WebApp.
assert.deepStrictEqual([tx.length, -saldo['5501'], saldo['5511'], beban, Math.round(lsp), saldo['1101'], saldo['1111'], saldo['1130'], saldo['1151'], -saldo['3331']],
  [171, 529840000, 387596072, 121200000, 22843928, 20017000, 163319050, 33727350, 54453928, 39016500]);
console.log('dataDummy.test OK');
