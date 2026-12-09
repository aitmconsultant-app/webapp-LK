// Jalankan: node tests/importExcel.test.js
const assert = require('assert');
const T = require('../src/Transaksi.js');
Object.assign(global, T); // di Apps Script semua file berbagi satu ruang global
const I = require('../src/ImportExcel.js');

// --- angka & tanggal dari sel Excel
assert.strictEqual(I.angkaImport_(1500000), 1500000);
assert.strictEqual(I.angkaImport_('Rp 1.500.000'), 1500000);
assert.strictEqual(I.angkaImport_('1.500.000,50'), 1500000.5);
assert.strictEqual(I.angkaImport_('1,500,000.50'), 1500000.5);
assert.strictEqual(I.angkaImport_('2500,5'), 2500.5);
assert.strictEqual(I.angkaImport_('(500)'), -500);
assert.strictEqual(I.angkaImport_(''), '');
assert.strictEqual(I.angkaImport_('-'), '');
assert.strictEqual(I.angkaImport_('abc'), 'abc'); // dibiarkan: validasi memberi pesan "harus berupa angka"
assert.strictEqual(I.tanggalImport_('2026-02-15'), '2026-02-15');
assert.strictEqual(I.tanggalImport_('5/2/2026'), '2026-02-05');
assert.strictEqual(I.tanggalImport_('15-02-2026'), '2026-02-15');
assert.strictEqual(I.caraBayarImport_('tunai'), 'Kas');
assert.strictEqual(I.caraBayarImport_('BANK'), 'Bank');
assert.strictEqual(I.caraBayarImport_('cek'), 'cek');
assert.strictEqual(I.namaAsal_('KAS', [5, 6, 7, 9]), 'KAS baris 5-7, 9');

// --- baris judul: boleh ada baris judul laporan di atasnya, urutan kolom bebas, nama kolom alternatif
const p = I.petaKolom_([['CV XYZ'], [], ['Debit', 'Tgl', 'No. Bukti', 'Keterangan', 'Kode Akun', 'Credit']]);
assert.deepStrictEqual(p, { baris: 2, peta: { debet: 0, tanggal: 1, noBukti: 2, uraian: 3, akun: 4, kredit: 5 } });
assert.strictEqual(I.petaKolom_([['Nama', 'Alamat']]), null);

// --- pengelompokan per No. Bukti
const J = ['Tanggal', 'No Bukti', 'Uraian', 'Akun', 'Debet', 'Kredit', 'Catatan', 'Pihak'];
const tabs = {
  PETUNJUK: [['abaikan']],
  Kas: [J,
    ['2026-01-14', 'KK-01', 'Bensin', '6611 - BENSIN', '600.000', '', '', 'SPBU'],
    ['', '', '', 1101, '', 600000, '', ''],                    // lanjutan: No Bukti & Tanggal kosong
    ['2026-01-15', 'KK-02', 'Listrik', 6620, 300000, '', '', ''],
    ['2026-01-15', '', '', 1101, '', 300000, '', ''],           // lanjutan: tanggal sama, No Bukti kosong
    [],
    ['2026-01-16', 'KK-03', 'Air', 6621, 100000, '', '', ''],
    ['2026-01-17', 'KK-03', '', 1101, '', 100000, '', ''],      // tanggal berbeda dalam satu bukti
    ['2026-01-18', '', 'tanpa bukti', 6611, 5, '', '', '']],
  REGISTER_BELI: [['Tanggal', 'No Bukti', 'Supplier', 'Kode Barang', 'Qty', 'Harga', 'PPN', 'PPh 22', 'Cara Bayar'],
    ['2026-02-01', 'PB-1', 'PT A', 'BRG-001', 10, 5000, 5500, '', 'tempo']],
  Lain: [['x']]
};
const k = I.kelompokkanImport_(tabs);
assert.deepStrictEqual(k.diabaikan, ['Lain (nama tab tidak dikenal)']);
assert.deepStrictEqual(k.drafts.map((d) => [d.sheet, d.noBukti, d.asal]), [
  ['KAS', 'KK-01', 'KAS baris 2-3'], ['KAS', 'KK-02', 'KAS baris 4-5'], ['KAS', 'KK-03', 'KAS baris 7-8'], ['KAS', '', 'KAS baris 9'],
  ['REGISTER_BELI', 'PB-1', 'Register Beli baris 2']]);
const kk1 = k.drafts[0];
assert.deepStrictEqual([kk1.tanggal, kk1.uraian, kk1.pihak], ['2026-01-14', 'Bensin', 'SPBU']);
assert.deepStrictEqual(kk1.baris, [{ akun: '6611', debet: 600000, kredit: '' }, { akun: '1101', debet: '', kredit: 600000 }]);
assert.match(k.drafts[2].error, /Tanggal berbeda/);
assert.strictEqual(k.drafts[4].caraBayar, 'Kredit');

// --- pengecekan: memakai validasi input manual + bukti dobel (sudah ada di sheet / dobel di file)
const ctx = { tahun: 2026, akunAktif: { 1101: 1, 6611: 1, 6620: 1, 6621: 1 }, barangAktif: { 'BRG-001': 1 }, buktiAktif: { 'KK-02': true } };
const c = { KAS: ctx, REGISTER_BELI: ctx };
const hasil = I.periksaImport_(k.drafts.concat([Object.assign({}, kk1)]), c);
const pola = [/^$/, /sudah dipakai/, /Tanggal berbeda/, /No. bukti wajib diisi/, /^$/, /lebih dari sekali/];
hasil.forEach((d, i) => assert.match(d.error, pola[i], i + ': ' + d.error));
assert.match(hasil[1].error, /sudah dipakai/);
assert.match(hasil[5].error, /lebih dari sekali/);
// setelah admin memperbaiki tanggal, WebApp mengirim ulang tanpa error -> lolos
assert.strictEqual(I.periksaImport_([Object.assign({}, k.drafts[2], { error: '', tanggal: '2026-01-16' })], c)[0].error, '');
// tab yang tidak dimiliki klien
assert.match(I.periksaImport_([Object.assign({}, kk1, { sheet: 'JM' })], c)[0].error, /tidak memiliki tab JM/);

// --- akun tidak ada di COA: ditolak + arahan ke Super Admin
const tanpaAkun = I.periksaImport_([Object.assign({}, kk1, { noBukti: 'KK-09', baris: [{ akun: '9999', debet: 5 }, { akun: '1101', kredit: 5 }] })], c)[0];
assert.match(tanpaAkun.error, /9999 tidak ada di COA.*hanya bisa ditambahkan Super Admin/);

// --- saran COA dari riwayat pihak (tidak mengikat, tidak memengaruhi error)
const riwayat = { spbu: { pihak: 'SPBU', noBukti: 'KK-LAMA', baris: [{ akun: '6612', sisi: 'D' }, { akun: '1101', sisi: 'K' }] } };
const sar = I.saranImport_(kk1, riwayat); // kk1 memakai 6611 & 1101, riwayat 6612 & 1101
assert.deepStrictEqual(sar, { pihak: 'SPBU', noBukti: 'KK-LAMA', akun: [{ kode: '6612', sisi: 'D' }, { kode: '1101', sisi: 'K' }] });
assert.strictEqual(I.saranImport_(Object.assign({}, kk1, { baris: [{ akun: '1101' }, { akun: '6612 - BBM' }] }), riwayat), null); // sudah sama
assert.strictEqual(I.saranImport_(Object.assign({}, kk1, { pihak: 'Toko Lain' }), riwayat), null); // belum ada riwayat
assert.strictEqual(I.saranImport_(k.drafts[4], riwayat), null); // register: tidak ada saran COA
const dgnSaran = I.periksaImport_([Object.assign({}, kk1, { noBukti: 'KK-10' })], { KAS: Object.assign({}, ctx, { saran: riwayat }) })[0];
assert.strictEqual(dgnSaran.error, '');
assert.strictEqual(dgnSaran.saran.noBukti, 'KK-LAMA');

console.log('importExcel.test.js OK');
