// Jalankan: node tests/transaksi.test.js
const assert = require('assert');
const T = require('../src/Transaksi.js');

// anti formula-injection: semua teks diberi awalan ' (Sheets menyimpannya sebagai teks apa adanya)
assert.strictEqual(T.teksAman_('=HYPERLINK("x")'), '\'=HYPERLINK("x")');
['+62', '-5', '@a', 'Bensin', '001'].forEach(s => assert.strictEqual(T.teksAman_(s), "'" + s));
assert.strictEqual(T.teksAman_('  '), '');

// kolom rumus dilewati
assert.deepStrictEqual(T.segmen_(13, [4]), [[0, 4], [5, 13]]);
assert.deepStrictEqual(T.segmen_(17, [5, 6, 9, 12]), [[0, 5], [7, 9], [10, 12], [13, 17]]);

const ctx = (bukti = {}) => ({ tahun: 2026, akunAktif: { '1101': 1, '6611': 1 }, barangAktif: { 'BRG-001': 1 }, buktiAktif: bukti });
const jurnal = (ubah = {}) => Object.assign({ sheet: 'KAS', tanggal: '2026-02-15', noBukti: 'KK-002', uraian: 'Bensin', pihak: 'SPBU 54',
  baris: [{ akun: '6611 - BENSIN', debet: '500000', kredit: '' }, { akun: '1101', debet: '', kredit: 500000 }, { akun: '', debet: '', kredit: '' }] }, ubah);
const gagal = (data, pola, c = ctx()) => assert.throws(() => T.validasiTransaksi_(data, c), pola);

const n = T.validasiTransaksi_(jurnal(), ctx());
assert.deepStrictEqual(n.baris, [{ akun: '6611', debet: 500000, kredit: 0 }, { akun: '1101', debet: 0, kredit: 500000 }]);
gagal(jurnal({ tanggal: '2025-12-31' }), /tahun buku 2026/);
gagal(jurnal({ tanggal: '2026-02-30' }), /tidak valid/);
gagal(jurnal({ tanggal: '' }), /Tanggal wajib/);
gagal(jurnal({ noBukti: ' ' }), /No. bukti wajib/);
gagal(jurnal({ noBukti: 'kk-002' }), /sudah dipakai/, ctx({ 'KK-002': true }));
gagal(jurnal({ uraian: '' }), /Uraian wajib/);
gagal(jurnal({ noBukti: 'auto-proses-2026-01' }), /AUTO-/);
gagal(jurnal({ baris: [{ akun: '6611', debet: 1 }] }), /minimal 2 baris/);
gagal(jurnal({ baris: [{ akun: '7701', debet: 5 }, { akun: '1101', kredit: 5 }] }), /7701 tidak ada di COA.*nonaktif/);
gagal(jurnal({ baris: [{ akun: '6611', debet: 5, kredit: 5 }, { akun: '1101', kredit: 5 }] }), /salah satu saja/);
gagal(jurnal({ baris: [{ akun: '6611', debet: 0 }, { akun: '1101', kredit: 0 }] }), /salah satu saja/);
gagal(jurnal({ baris: [{ akun: '6611', debet: -5 }, { akun: '1101', kredit: 5 }] }), /tidak boleh negatif/);
gagal(jurnal({ baris: [{ akun: '6611', debet: 'abc' }, { akun: '1101', kredit: 5 }] }), /harus berupa angka/);
gagal(jurnal({ baris: [{ akun: '6611', debet: 500 }, { akun: '1101', kredit: 499.99 }] }), /tidak seimbang/);
T.validasiTransaksi_(jurnal({ baris: [{ akun: '6611', debet: 0.1 }, { akun: '6611', debet: 0.2 }, { akun: '1101', kredit: 0.3 }] }), ctx()); // tanpa galat floating point

// baris jurnal: kolom E (rumus) null, kode & teks berawalan '
const rows = T.bangunBaris_(n, 'TX-1', s => 'D:' + s);
assert.deepStrictEqual(rows[0], ['TX-1-1', 'D:2026-02-15', "'KK-002", "'6611", null, "'Bensin", 500000, '', 'Aktif', 'WEBAPP', '', '', "'SPBU 54"]);
assert.strictEqual(rows[1][7], 500000);

// register beli/jual
const beli = { sheet: 'REGISTER_BELI', tanggal: '2026-01-10', noBukti: 'BK-002', pihak: 'CV Alfa', caraBayar: 'Bank',
  baris: [{ kodeBarang: 'BRG-001 - Printer', qty: '20', harga: '1100000', ppn: '2420000', pph22: '' }] };
const nb = T.validasiTransaksi_(beli, ctx());
const rb = T.bangunBaris_(nb, 'TX-2', s => s)[0];
assert.strictEqual(rb.length, 17);
assert.deepStrictEqual([rb[3], rb[4], rb[7], rb[8], rb[10], rb[11], rb[13]], ["'CV Alfa", "'BRG-001", 20, 1100000, 2420000, 0, 'Bank']);
[5, 6, 9, 12].forEach(i => assert.strictEqual(rb[i], null));
gagal(Object.assign({}, beli, { pihak: '' }), /Supplier wajib/);
gagal(Object.assign({}, beli, { caraBayar: 'Transfer' }), /Cara bayar wajib dipilih/);
gagal(Object.assign({}, beli, { baris: [{ kodeBarang: 'BRG-009', qty: 1, harga: 1 }] }), /BRG-009 tidak ada/);
gagal(Object.assign({}, beli, { baris: [{ kodeBarang: 'BRG-001', qty: 0, harga: 1 }] }), /Qty harus lebih dari 0/);
gagal(Object.assign({}, beli, { baris: [] }), /minimal 1 baris barang/);

const jual = Object.assign({}, beli, { sheet: 'REGISTER_JUAL', noBukti: 'INV-001', pihak: 'Toko A', noFaktur: '010.000-26.1', noBukpot: '', tglBukpot: '2026-13-01' });
gagal(jual, /Tanggal bukpot/);
jual.tglBukpot = '';
gagal(Object.assign({}, jual, { pihak: '' }), /Customer wajib/);
const rj = T.bangunBaris_(T.validasiTransaksi_(jual, ctx()), 'TX-3', s => s)[0];
assert.strictEqual(rj.length, 20);
[6, 7, 10, 13].forEach(i => assert.strictEqual(rj[i], null));

// keForm_ adalah kebalikan bangunBaris_ (untuk mode edit)
const tanpaPetik = r => r.map(v => typeof v === 'string' ? v.replace(/^'/, '') : v);
const fj = T.keForm_('REGISTER_JUAL', [tanpaPetik(rj)]);
assert.deepStrictEqual([fj.noBukti, fj.noFaktur, fj.pihak, fj.caraBayar, fj.baris[0].kodeBarang, fj.baris[0].qty], ['INV-001', '010.000-26.1', 'Toko A', 'Bank', 'BRG-001', 20]);
const fb = T.keForm_('REGISTER_BELI', [tanpaPetik(rb)]);
assert.deepStrictEqual([fb.pihak, fb.caraBayar, fb.baris[0].harga, fb.baris[0].ppn], ['CV Alfa', 'Bank', 1100000, 2420000]);
const fk = T.keForm_('KAS', rows.map(tanpaPetik));
assert.deepStrictEqual([fk.uraian, fk.pihak, fk.baris[1].akun, fk.baris[1].kredit], ['Bensin', 'SPBU 54', '1101', 500000]);

// saran: bukti Aktif terakhir per pihak, yang Batal diabaikan
const isi = [
  ['a', '', 'KK-1', '6611', '', '', 100, '', 'Aktif', '', '', '', 'SPBU 54'], ['b', '', 'KK-1', '1101', '', '', '', 100, 'Aktif', '', '', '', 'SPBU 54'],
  ['c', '', 'KK-2', '7731', '', '', 50, '', 'Aktif', '', '', '', 'spbu 54'], ['d', '', 'KK-2', '1101', '', '', '', 50, 'Aktif', '', '', '', 'spbu 54'],
  ['e', '', 'KK-3', '7729', '', '', 9, '', 'Batal', '', '', '', 'SPBU 54'], ['f', '', 'KK-3', '1101', '', '', '', 9, 'Batal', '', '', '', 'SPBU 54'],
];
const s = T.hitungSaran_('KAS', isi)['spbu 54'];
assert.deepStrictEqual(s.baris, [{ akun: '7731', sisi: 'D' }, { akun: '1101', sisi: 'K' }]);
assert.strictEqual(s.noBukti, 'KK-2');
assert.deepStrictEqual(Object.keys(T.buktiAktif_(isi, 'KAS', 'kk-1')), ['KK-2']);
assert.deepStrictEqual(T.barisAktif_(isi, 'KAS', 'KK-2').map(x => x.baris), [4, 5]);
assert.strictEqual(T.hitungSaran_('REGISTER_BELI', [tanpaPetik(rb)])['cv alfa'].caraBayar, 'Bank');


// barang baru & alias nama nota (siapkanBarang_)
{
  const master = [['Kode_Barang', 'Nama_Barang', 'Satuan', 'Qty_Awal', 'Harga_Awal', 'Nilai_Awal', 'Harga_Jual', 'Status', '', 'Alias_Nota'],
    ['BRG-001', 'Gula Pasir', 'kg', 0, 0, 0, '', 'Aktif', '', 'Gula Pasir Lokal; GULA 1KG'],
    ['BRG-007', 'Garam', 'pcs', 0, 0, 0, '', 'Nonaktif', '', '']];
  const barang = T.barangDariIsi_(master);
  assert.deepStrictEqual(barang, [{ kode: 'BRG-001', nama: 'Gula Pasir', alias: ['Gula Pasir Lokal', 'GULA 1KG'] }]);
  const r = T.siapkanBarang_([
    { kodeBarang: '__BARU__', namaBaru: ' Tepung  Terigu ', satuanBaru: 'sak', namaOcr: 'Tepung Terigu Cap Kunci', qty: 1 },
    { kodeBarang: '__BARU__', namaBaru: 'tepung terigu', qty: 2 },            // nama sama dalam satu bukti -> kode sama, tidak dobel
    { kodeBarang: '__BARU__', namaBaru: 'gula pasir', qty: 3 },               // sudah ada di master -> pakai kode lama
    { kodeBarang: 'BRG-001', namaOcr: 'Gula Kristal Putih', qty: 4 },         // dipetakan ke barang lama -> jadi alias
    { kodeBarang: 'BRG-001', namaOcr: 'gula pasir lokal', qty: 5 }            // alias sudah dikenal -> tidak ditambah lagi
  ], barang, ['BRG-001', 'BRG-007']);
  assert.deepStrictEqual(r.baris.map(b => b.kodeBarang), ['BRG-008', 'BRG-008', 'BRG-001', 'BRG-001', 'BRG-001']);
  assert.deepStrictEqual(r.baru, [{ kode: 'BRG-008', nama: 'Tepung Terigu', satuan: 'sak', alias: 'Tepung Terigu Cap Kunci' }]);
  assert.deepStrictEqual(r.alias, [{ kode: 'BRG-001', alias: 'Gula Kristal Putih' }]);
  assert.ok(!('namaBaru' in r.baris[0]) && !('namaOcr' in r.baris[3]));
  assert.throws(() => T.siapkanBarang_([{ kodeBarang: '__BARU__', namaBaru: ' ' }], [], []), /Baris 1: nama barang baru wajib/);
  // hasilnya lolos validasi bila kode baru dianggap aktif
  const v = T.validasiTransaksi_({ sheet: 'REGISTER_BELI', tanggal: '2026-03-01', noBukti: 'B-1', pihak: 'Toko A', caraBayar: 'Kas',
    baris: r.baris.slice(0, 1).map(b => Object.assign(b, { harga: 1000 })) }, Object.assign(ctx(), { barangAktif: { 'BRG-008': 1 } }));
  assert.strictEqual(v.baris[0].kodeBarang, 'BRG-008');
}
// ---- Tahap 1 bulk: sumber BULK & deteksi nota mirip
{
  const n2 = T.validasiTransaksi_(jurnal(), ctx());
  assert.strictEqual(T.bangunBaris_(Object.assign({}, n2, { sumber: 'BULK', linkBukti: 'http://x' }), 'TX-1', (s) => s)[0][9], 'BULK');
  assert.strictEqual(T.bangunBaris_(Object.assign({}, n2, { sumber: 'OCR', linkBukti: 'http://x' }), 'TX-1', (s) => s)[0][9], 'OCR');
  assert.strictEqual(T.bangunBaris_(Object.assign({}, n2, { sumber: 'HACK' }), 'TX-1', (s) => s)[0][9], 'WEBAPP');

  const tg = (s) => s; // tanggal di isi sheet sudah 'yyyy-MM-dd' untuk tes
  // KAS: [id, tgl, no, akun, rumus, uraian, debet, kredit, status, sumber, link, catatan, pihak]
  const kas = [
    ['TX-1-1', '2026-02-15', 'KK-001', '6611', null, 'Bensin', 500000, '', 'Aktif', 'WEBAPP', '', '', 'SPBU 54'],
    ['TX-1-2', '2026-02-15', 'KK-001', '1101', null, 'Bensin', '', 500000, 'Aktif', 'WEBAPP', '', '', 'SPBU 54'],
    ['TX-2-1', '2026-02-15', 'KK-009', '6611', null, 'Bensin', 500000, '', 'Batal', 'WEBAPP', '', '', 'SPBU 54'],
    ['TX-3-1', '2026-02-15', 'KK-010', '6611', null, 'Parkir', 500000, '', 'Aktif', 'WEBAPP', '', '', 'Toko Lain'],
    ['AUTO-1', '2026-02-15', 'AUTO-PR', '6611', null, 'x', 500000, '', 'Aktif', 'PROSES', '', '', '']];
  const draft = (u = {}) => Object.assign({ noBukti: 'NOTA-77', tanggal: '2026-02-15', pihak: 'spbu 54',
    baris: [{ akun: '6611', debet: '500000', kredit: '' }, { akun: '1101', debet: '', kredit: '500000' }] }, u);
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft(), tg), ['KK-001']); // Batal, pihak lain, AUTO diabaikan
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft({ pihak: '' }), tg), ['KK-001', 'KK-010']); // pihak kosong = cocok semua
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft({ noBukti: 'kk-001' }), tg), []); // nomor sama ditangani noSama
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft({ tanggal: '2026-02-16' }), tg), []);
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft({ baris: [{ debet: 499999 }] }), tg), []);
  assert.deepStrictEqual(T.buktiMirip_(kas, 'KAS', draft({ baris: [] }), tg), []); // total 0 tidak dibandingkan

  // REGISTER_BELI: [id, tgl, no, supplier, kode, r, r, qty, harga, r, ppn, pph22, r, cara, status, sumber, link]
  const beli = [['TX-5-1', '2026-03-01', 'INV-1', 'PT Sumber', 'BRG-001', null, null, 2, 100000, null, 22000, 0, null, 'Kredit', 'Aktif', 'OCR', '']];
  assert.deepStrictEqual(T.buktiMirip_(beli, 'REGISTER_BELI', { noBukti: 'INV-1B', tanggal: '2026-03-01', pihak: 'PT SUMBER',
    baris: [{ kodeBarang: 'BRG-001', qty: '2', harga: '100000', ppn: '22000' }] }, tg), ['INV-1']);
  assert.strictEqual(T.totalBukti_('REGISTER_BELI', [{ qty: 2, harga: 100000, ppn: 22000 }, { qty: 1, harga: 0.5 }]), 222000.5);
}
console.log('OK: semua uji transaksi lulus');
