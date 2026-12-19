// Jalankan: node tests/rekeningKoran.test.js
const assert = require('assert');
Object.assign(global, require('../src/Transaksi.js'), require('../src/ImportExcel.js'), require('../src/Proses.js'));
const R = require('../src/RekeningKoran.js');

// --- normalisasi: angka teks, baris tanpa nilai dibuang, arah & nilai
const r = R.normRekening_({ bank: 'BCA', no_rekening: '123-456-7890', saldo_awal: '395.000', saldo_akhir: '5.245.085,62',
  baris: [
    { tanggal: '2026-02-10', uraian: 'SETORAN TUNAI', pihak: null, masuk: '6.500.000', keluar: null, saldo: '6.895.000' },
    { tanggal: '2026-02-11', uraian: 'saldo', masuk: null, keluar: null },
    { tanggal: '2026-02-28', uraian: 'BIAYA ADM', masuk: null, keluar: 30000, saldo: 6865000 }] });
assert.strictEqual(r.baris.length, 2);
assert.deepStrictEqual([r.baris[0].arah, r.baris[0].nilai, r.baris[1].arah, r.baris[1].nilai], ['masuk', 6500000, 'keluar', 30000]);
assert.strictEqual(r.saldo_akhir, 5245085.62);

// --- cek saldo: awal + masuk - keluar = akhir
const c = R.cekSaldo_(r);
assert.deepStrictEqual([c.masuk, c.keluar, c.hitung, c.cocok], [6500000, 30000, 6865000, false]);
assert.strictEqual(R.cekSaldo_(Object.assign({}, r, { saldo_akhir: 6865000 })).cocok, true);
assert.strictEqual(R.cekSaldo_(Object.assign({}, r, { saldo_awal: null })).cocok, null);
// saldo berjalan per baris yang tidak nyambung = ada baris terlewat
assert.deepStrictEqual(R.cekSaldo_(r).loncat, []);
const loncat = R.normRekening_({ saldo_awal: 0, baris: [{ tanggal: '2026-02-01', masuk: 100, saldo: 100 }, { tanggal: '2026-02-02', masuk: 50, saldo: 250 }] });
assert.deepStrictEqual(R.cekSaldo_(loncat).loncat, [1]);

// --- akun bank: cocok nama bank / 4 digit terakhir rekening; satu-satunya bank = pasti
const coa = [{ kode: '1101', nama: 'Kas', kasBank: true }, { kode: '1111', nama: 'Bank BCA', kasBank: true },
  { kode: '1112', nama: 'Bank Mandiri 7890', kasBank: true }, { kode: '1130', nama: 'Piutang Usaha' }, { kode: '3331', nama: 'Hutang Usaha' },
  { kode: '5501', nama: 'Penjualan' }, { kode: '7761', nama: 'Beban Administrasi Bank' }, { kode: '8801', nama: 'Pendapatan Bunga Bank' },
  { kode: '7712', nama: 'Beban ATK' }];
assert.deepStrictEqual(R.akunBank_({ bank: 'PT Bank Central Asia (BCA)', no_rekening: '' }, coa), { akun: '1111', pasti: true });
assert.deepStrictEqual(R.akunBank_({ bank: 'Bank X', no_rekening: '123-456-7890' }, coa), { akun: '1112', pasti: true });
assert.deepStrictEqual(R.akunBank_({ bank: 'Bank X', no_rekening: '' }, coa), { akun: '1111', pasti: false });
assert.deepStrictEqual(R.akunBank_({ bank: '', no_rekening: '' }, coa.filter(a => a.kode !== '1112')), { akun: '1111', pasti: true });

// --- buku yang sudah tercatat & register kredit yang belum lunas
const tgl = v => String(v);
const kosong = n => new Array(n).fill('');
const jur = (no, t, akun, d, k, status) => Object.assign(kosong(13), { 0: no + '-1', 1: t, 2: no, 3: akun, 6: d, 7: k, 8: status || 'Aktif' });
const isi = {
  BANK: [jur('BM-01', '2026-02-26', '1111', 55000000, ''), jur('BM-01', '2026-02-26', '1101', '', 55000000),
    jur('BX-09', '2026-02-26', '1111', 55000000, '', 'Batal')],
  KAS: [], JM: [jur('AUTO-1', '2026-03-05', '1111', 24281250, '')],
  REGISTER_BELI: [Object.assign(kosong(17), { 1: '2026-01-20', 2: 'PB-087', 3: 'Riki Topas', 7: 1, 8: 88327500, 10: 0, 11: 0, 13: 'Kredit', 14: 'Aktif' })],
  REGISTER_JUAL: [Object.assign(kosong(20), { 1: '2026-03-01', 2: 'INV-112', 4: 'Toko Makmur', 8: 1, 9: 25000000, 11: 0, 12: 718750, 16: 'Kredit', 17: 'Aktif' })]
};
const buku = R.bukuRekening_(isi, tgl, { 1111: true, 1112: true });
assert.deepStrictEqual(buku.tercatat.map(x => [x.ref, x.arah, x.nilai]), [['BANK BM-01', 'masuk', 55000000]]); // Batal & AUTO- diabaikan
assert.deepStrictEqual(buku.terbuka.map(x => [x.ref, x.arah, x.nilai, x.nilaiBersih]),
  [['Register Beli PB-087', 'keluar', 88327500, 88327500], ['Register Jual INV-112', 'masuk', 25000000, 24281250]]);

// --- usulan tujuan per baris
const ctx = { coa: coa, akunBank: { akun: '1111', pasti: true }, tahun: 2026, adaJual: true, adaBeli: true,
  saran: { BANK: { 'kevin leonardi': { pihak: 'Kevin Leonardi', noBukti: 'BK-3', baris: [{ akun: '7712', sisi: 'D' }, { akun: '1111', sisi: 'K' }] } } },
  terpakai: { 'RK-0210-01': true }, tercatat: buku.tercatat, terbuka: buku.terbuka };
const baris = R.normRekening_({ baris: [
  { tanggal: '2026-02-10', uraian: 'Setoran tunai', masuk: 6500000 },
  { tanggal: '2026-02-15', uraian: 'Trsf e-banking', pihak: 'Kevin Leonardi', keluar: 50000 },
  { tanggal: '2026-02-27', uraian: 'Setoran tunai', masuk: 55000000 },
  { tanggal: '2026-02-26', uraian: 'Trsf e-banking', pihak: 'Riki Topas', keluar: 88327500 },
  { tanggal: '2026-02-28', uraian: 'Biaya adm', keluar: 30000 },
  { tanggal: '2026-02-28', uraian: 'Bunga', masuk: 3232.02 },
  { tanggal: '2026-03-05', uraian: 'Trsf dari Toko Makmur', masuk: 24281250 },
  { tanggal: '2025-12-31', uraian: 'Tarik tunai ATM', keluar: 1000000 }] }).baris;
const u = R.usulRekening_(baris, ctx);
assert.deepStrictEqual(u.map(x => x.tujuan), ['Pindahan kas → bank', 'Kas/bank biasa', 'Sudah tercatat', 'Pelunasan hutang',
  'Kas/bank biasa', 'Kas/bank biasa', 'Pelunasan piutang', 'Pindahan bank → kas']);
assert.strictEqual(u[2].ref, 'BANK BM-01'); // tanggal beda 1 hari tetap dianggap sama
assert.strictEqual(u[3].pihak, 'Riki Topas');
assert.strictEqual(u[6].pihak, 'Toko Makmur'); // pihak diambil dari register (nilai bersih setelah PPh 22)
assert.deepStrictEqual(u[0].pilihan, ['Kas/bank biasa', 'Sudah tercatat', 'Pelunasan piutang', 'Penjualan baru', 'Pindahan kas → bank']);
assert.deepStrictEqual(u[1].pilihan, ['Kas/bank biasa', 'Sudah tercatat', 'Pelunasan hutang', 'Pembelian baru', 'Pindahan bank → kas']);
assert.ok(u.every(x => x.opsi[x.tujuan])); // draft tujuan terpilih selalu ada

// draft jurnal BANK: nomor otomatis unik, bank di sisi yang benar, akun lawan per tujuan
const j0 = u[0].opsi['Pindahan kas → bank'];
assert.deepStrictEqual([j0.sheet, j0.noBukti, j0.baris], ['BANK', 'RK-0210-02', [{ akun: '1111', debet: 6500000, kredit: '' }, { akun: '1101', debet: '', kredit: 6500000 }]]);
assert.deepStrictEqual(j0.ragu, []);
assert.deepStrictEqual(u[1].opsi['Kas/bank biasa'].baris, [{ akun: '7712', debet: 50000, kredit: '' }, { akun: '1111', debet: '', kredit: 50000 }]); // dari riwayat pihak
assert.deepStrictEqual(u[1].opsi['Kas/bank biasa'].ragu, []);
assert.strictEqual(u[4].opsi['Kas/bank biasa'].baris[0].akun, '7761'); // kata kunci adm -> beban administrasi bank
assert.deepStrictEqual(u[4].opsi['Kas/bank biasa'].ragu, ['baris.0.akun']); // dari kata kunci = tetap dicek
assert.strictEqual(u[5].opsi['Kas/bank biasa'].baris[1].akun, '8801');
assert.strictEqual(u[3].opsi['Pelunasan hutang'].baris[0].akun, '3331');
assert.strictEqual(u[6].opsi['Pelunasan piutang'].baris[1].akun, '1130');
assert.ok(u[7].opsi['Pindahan bank → kas'].ragu.indexOf('tanggal') !== -1); // di luar tahun buku
assert.ok(u[7].catatan.some(x => /tahun buku/.test(x)));
// penjualan baru: form Register Jual, cara bayar Bank, barang diisi admin
const rj = u[6].opsi['Penjualan baru'];
assert.deepStrictEqual([rj.sheet, rj.caraBayar, rj.pihak, rj.noBukti, rj.baris.length], ['REGISTER_JUAL', 'Bank', 'Toko Makmur', '', 1]);
assert.ok(rj.ragu.indexOf('noBukti') !== -1 && rj.ragu.indexOf('baris.0.kodeBarang') !== -1);
assert.strictEqual(u[1].opsi['Pembelian baru'].sheet, 'REGISTER_BELI');
// klien tanpa register (JASA): pilihan penjualan/pembelian baru tidak ada
const jasa = R.usulRekening_(baris.slice(0, 1), Object.assign({}, ctx, { adaJual: false, adaBeli: false, terpakai: {} }));
assert.deepStrictEqual(jasa[0].pilihan, ['Kas/bank biasa', 'Sudah tercatat', 'Pelunasan piutang', 'Pindahan kas → bank']);
// akun bank belum pasti: baris bank ditandai kuning
const ragu = R.usulRekening_(baris.slice(0, 1), Object.assign({}, ctx, { akunBank: { akun: '1111', pasti: false }, terpakai: {} }));
assert.deepStrictEqual(ragu[0].opsi['Pindahan kas → bank'].ragu, ['baris.0.akun']);
// tiap bukti tercatat hanya dipakai satu baris
const dua = R.usulRekening_(R.normRekening_({ baris: [{ tanggal: '2026-02-26', masuk: 55000000 }, { tanggal: '2026-02-26', masuk: 55000000 }] }).baris,
  Object.assign({}, ctx, { terpakai: {} }));
assert.deepStrictEqual(dua.map(x => x.tujuan), ['Sudah tercatat', 'Kas/bank biasa']);


// --- Import Excel: bukti BANK 2 baris (satu akun bank + satu lawan) diberi Tujuan seperti rekening koran
const bk = (no, tgl, bankDebet, nilai, lawan, pihak) => ({ sheet: 'BANK', tanggal: tgl, noBukti: no, uraian: 'u ' + no, pihak: pihak || '', catatan: 'cat',
  baris: bankDebet ? [{ akun: '1111', debet: nilai, kredit: '' }, { akun: lawan, debet: '', kredit: nilai }] : [{ akun: lawan, debet: nilai, kredit: '' }, { akun: '1111', debet: '', kredit: nilai }] });
const drafts = [bk('X-1', '2026-02-26', true, 55000000, '5501'),            // sama dengan bukti tercatat BM (nilai & tanggal) -> Sudah tercatat
  bk('X-2', '2026-03-05', true, 24281250, '5501', 'Toko Makmur'),             // cocok register Kredit, tapi isi file dipertahankan
  { sheet: 'BANK', tanggal: '2026-02-01', noBukti: 'X-3', baris: [{ akun: '1111', debet: 10, kredit: '' }, { akun: '5501', debet: '', kredit: 6 }, { akun: '7712', debet: '', kredit: 4 }] },
  { sheet: 'KAS', tanggal: '2026-02-01', noBukti: 'X-4', baris: [] }];
const ti = R.tujuanImport_(drafts, Object.assign({}, ctx, { terpakai: {} }));
assert.deepStrictEqual(ti.map(d => d.tujuan), ['Sudah tercatat', 'Kas/bank biasa', undefined, undefined]); // 3 baris / bukan BANK: tidak diberi Tujuan
assert.ok(/Sudah tercatat di BANK/.test(ti[0].error) && !ti[1].error);
assert.ok(ti[0].ref && ti[0].pilihan.indexOf('Penjualan baru') !== -1);
assert.strictEqual(ti[1].usul, 'Pelunasan piutang (Register Jual INV-112)');
assert.strictEqual(ti[0].baris[1].akun, '5501'); // isi file tidak diubah
const rj2 = ti[1].opsi['Penjualan baru'];
assert.deepStrictEqual([rj2.sheet, rj2.noBukti, rj2.tanggal, rj2.caraBayar], ['REGISTER_JUAL', 'X-2', '2026-03-05', 'Bank']);
const pl = ti[1].opsi['Pelunasan piutang'];
assert.deepStrictEqual([pl.sheet, pl.noBukti, pl.uraian, pl.catatan, pl.baris[1].akun], ['BANK', 'X-2', 'u X-2', 'cat', '1130']);
assert.ok(!('Kas/bank biasa' in ti[1].opsi) && !('Sudah tercatat' in ti[1].opsi)); // dua itu = isi file sendiri

// --- rekening koran panjang: hitung halaman PDF, pecah per 5 halaman, gabung hasil tiap bagian
assert.strictEqual(R.hitungHalamanPdf_('%PDF-1.4 1 0 obj<</Type /Pages /Count 12 /Kids[]>> <</Type/Page/Parent 1 0 R>> <</Type /Page /X 1>>'), 12);
assert.strictEqual(R.hitungHalamanPdf_('<</Type/Page>><</Type/Page>><</Type/Pages/Kids[]>>'), 2); // tanpa /Count: hitung objek Page
assert.strictEqual(R.hitungHalamanPdf_('%PDF-1.7 stream... terkompres'), 0); // tidak terbaca = 0 (dibaca utuh seperti biasa)
assert.deepStrictEqual(R.potongHalaman_(12, 5), [[1, 5], [6, 10], [11, 12]]);
assert.deepStrictEqual(R.potongHalaman_(5, 5), []); // cukup satu panggilan
assert.deepStrictEqual(R.potongHalaman_(0, 5), []);
const g = R.gabungRekening_([
  { bank: 'BCA', no_rekening: '123', periode_awal: '2026-01-01', periode_akhir: '2026-01-31', saldo_awal: 1000, saldo_akhir: null, baris: [{ tanggal: '2026-01-02', masuk: 500 }] },
  { bank: null, no_rekening: null, saldo_awal: null, saldo_akhir: null, baris: [{ tanggal: '2026-01-10', keluar: 200 }] },
  { bank: 'BCA', periode_akhir: '2026-02-28', saldo_awal: 999, saldo_akhir: 1300, baris: [{ tanggal: '2026-02-01', masuk: 0, keluar: 0 }, { tanggal: '2026-02-05', masuk: 0, keluar: 0 }] }]);
assert.deepStrictEqual([g.bank, g.no_rekening, g.periode_awal, g.periode_akhir, g.saldo_awal, g.saldo_akhir, g.baris.length], ['BCA', '123', '2026-01-01', '2026-02-28', 1000, 1300, 4]);
assert.strictEqual(R.cekSaldo_(R.normRekening_(g)).cocok, true); // 1000 + 500 - 200 = 1300 (baris nol dibuang)
assert.ok(/halaman 6 sampai 10 dari 12/.test(R.promptBagianRk_(6, 10, 12)));
console.log('rekeningKoran OK');
