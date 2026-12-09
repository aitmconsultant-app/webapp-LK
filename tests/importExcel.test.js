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
assert.deepStrictEqual(k.diabaikan, []);
assert.deepStrictEqual(k.perluAi.map((t) => t.nama), ['Lain']); // tab tak dikenal -> dibaca AI (Tahap B)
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

// ================= Tahap B: format bebas dibaca lewat peta kolom dari AI
assert.strictEqual(I.indeksKolom_('A'), 0);
assert.strictEqual(I.indeksKolom_('n'), 13);
assert.strictEqual(I.indeksKolom_('AB'), 27);
assert.strictEqual(I.indeksKolom_('1'), -1);
assert.strictEqual(I.hurufKolom_(27), 'AB');
// judul jurnal tanpa kolom Akun (bentuk LKH) tidak dianggap format baku -> ke AI
assert.deepStrictEqual(I.kelompokkanImport_({ KAS: [['TANGGAL', 'NO. BUKTI', 'URAIAN', 'DEBET', 'KREDIT'], ['2026-01-01', '', 'x', 5, '']] }).perluAi.map((t) => t.nama), ['KAS']);

// contoh untuk AI: hanya baris berisi, sel kosong dibuang, nomor baris asli
const lkh = [
  [null, null, null, null, null, 'LAPORAN KAS HARIAN'],
  [],
  [null, 'KODE', null, null, null, 'TANGGAL', 'NO. BUKTI', 'URAIAN', 'NAMA PERKIRAAN', 'KODE', null, null, 'DEBET', 'KREDIT'],
  ['BULAN', 'DEBET', 'KREDIT', null, null, null, null, null, null, 'PERK SEHARUSNYA', 'PERK LAMA', 'KAS'],
  [1, '7701 1', '1101 1', 5400000, null, '2026-01-31', null, 'Gaji Karyawan', 'BEBAN GAJI STAFF', 7701, null, 1101, null, 5400000],
  [1, '1101 1', '4101 1', 2000000, null, '', null, 'Penjualan tunai', 'PENJUALAN', 4101, null, 1101, 2000000, null],
  [null, null, null, null, null, '2026-02-01', null, 'Saldo akhir Januari', null, null, null, null, 9999, null],
  [null, null, null, null, null, '2026-02-02', null, 'kosong', null, 6611, null, 1101, null, null],
  [2, '6620 2', '1101 2', 300000, null, '2026-02-03', 'BKK-7', 'Listrik', 'BEBAN LISTRIK', 6620, null, 1101, null, 300000],
  [2, '6621 2', '1101 2', 100000, null, '2026-02-03', 'BKK-7', 'Air', 'BEBAN AIR', 6621, null, 1101, null, 100000]
];
const contoh = I.contohTabAi_([{ nama: 'KAS', rows: lkh }]);
assert.match(contoh, /^=== TAB "KAS" \(10 baris\) ===\nbaris 1: F=LAPORAN KAS HARIAN\nbaris 3: B=KODE \| F=TANGGAL/);
assert.doesNotMatch(contoh, /baris 2:/);

// jawaban AI diperiksa: jenis/bentuk/kolom/peran wajib
const jawab = { tab: [
  { nama: 'KAS', jenis: 'KAS', bentuk: 'tunggal', barisJudul: 4, kolom: { tanggal: 'F', noBukti: 'G', uraian: 'H', namaAkun: 'I', akunLawan: 'J', akunKas: 'L', masuk: 'M', keluar: 'N', ngawur: 'Z' }, keterangan: 'Kas harian satu sisi' },
  { nama: 'NRC', jenis: 'ABAIKAN' },
  { nama: 'X', jenis: 'KAS', bentuk: 'jurnal', barisJudul: 1, kolom: { tanggal: 'A', akun: '??' } },
  { nama: 'Y', jenis: 'KAS', bentuk: 'tunggal', barisJudul: 1, kolom: { tanggal: 'A', akunLawan: 'B', masuk: 'C' } },
  { nama: 'Z', jenis: 'HUTANG', bentuk: 'jurnal' }] };
const peta = I.bacaPetaAi_(jawab, ['KAS', 'NRC', 'X', 'Y', 'Z', 'Hilang']);
assert.deepStrictEqual(peta.KAS, { jenis: 'KAS', bentuk: 'tunggal', baris: 3, akunKasTetap: '', keterangan: 'Kas harian satu sisi',
  peta: { tanggal: 5, noBukti: 6, uraian: 7, namaAkun: 8, akunLawan: 9, akunKas: 11, masuk: 12, keluar: 13 } });
assert.match(peta.NRC.abaikan, /bukan daftar transaksi/);
assert.match(peta.X.abaikan, /tidak menemukan kolom akun, debet\/kredit/);
assert.match(peta.Y.abaikan, /akun kas\/bank/);
assert.match(peta.Z.abaikan, /tidak dikenal: HUTANG/);
assert.match(peta.Hilang.abaikan, /tidak terbaca AI/);

// bentuk tunggal -> jurnal dua sisi, nomor otomatis lanjut dari yang sudah ada, baris saldo & tanpa nilai dilewati
const nomor = {};
const u = I.ubahTabAi_('KAS', lkh, peta.KAS, { tahun: 2026, buktiAktif: { 'KAS-2026-0004': true, 'KK-1': true }, nomor: nomor });
assert.strictEqual(u.dilewati, 2);
assert.deepStrictEqual(u.drafts.map((d) => [d.noBukti, d.tanggal, d.asal]), [
  ['KAS-2026-0005', '2026-01-31', 'KAS baris 5'], ['KAS-2026-0006', '2026-01-31', 'KAS baris 6'], ['BKK-7', '2026-02-03', 'KAS baris 9-10']]);
assert.deepStrictEqual(u.drafts[0].baris, [{ akun: '7701', debet: 5400000, kredit: '' }, { akun: '1101', debet: '', kredit: 5400000 }]);
assert.deepStrictEqual(u.drafts[1].baris, [{ akun: '1101', debet: 2000000, kredit: '' }, { akun: '4101', debet: '', kredit: 2000000 }]);
assert.deepStrictEqual(u.drafts[2].baris, [{ akun: '6620', debet: 300000, kredit: '' }, { akun: '1101', debet: '', kredit: 400000 }, { akun: '6621', debet: 100000, kredit: '' }]);
assert.strictEqual(u.drafts[0].contoh, 'Gaji Karyawan / BEBAN GAJI STAFF');
assert.ok(u.drafts.every((d) => d.ai && d.error === ''));
assert.strictEqual(nomor['KAS-2026-'], 6); // tab berikutnya ke KAS melanjutkan 0007

// bentuk duaAkun: kolom akun debet & kredit per baris
const p2 = I.bacaPetaAi_({ tab: [{ nama: 'KAS', jenis: 'KAS', bentuk: 'duaAkun', barisJudul: 4, kolom: { tanggal: 'F', uraian: 'H', akunDebet: 'B', akunKredit: 'C', nilai: 'D' } }] }, ['KAS']).KAS;
const u2 = I.ubahTabAi_('KAS', lkh, p2, { tahun: 2026, buktiAktif: {}, nomor: {} });
assert.deepStrictEqual(u2.drafts.slice(0, 2).map((d) => d.baris), [
  [{ akun: '7701', debet: 5400000, kredit: '' }, { akun: '1101', debet: '', kredit: 5400000 }],
  [{ akun: '1101', debet: 2000000, kredit: '' }, { akun: '4101', debet: '', kredit: 2000000 }]]);
// draft AI lolos validasi yang sama dengan input manual
const ctxAi = { KAS: { tahun: 2026, akunAktif: { 1101: 1, 6620: 1, 6621: 1, 4101: 1 }, barangAktif: {}, buktiAktif: {} } };
const cekAi = I.periksaImport_(u.drafts, ctxAi);
assert.deepStrictEqual(cekAi.map((d) => d.error === ''), [false, true, true]); // 7701 tidak ada di COA
// bentuk jurnal dari AI memakai pengelompokan per No. Bukti, asal memakai nama tab di file
const pj = { jenis: 'JM', bentuk: 'jurnal', baris: 0, peta: { tanggal: 0, noBukti: 1, akun: 2, debet: 3, kredit: 4 } };
const uj = I.ubahTabAi_('Jurnal Umum', [['tgl', 'no', 'perk', 'D', 'K'], ['2026-03-01', 'JU-1', 6611, 5, ''], ['', '', 1101, '', 5]], pj, { tahun: 2026, nomor: {} });
assert.deepStrictEqual(uj.drafts.map((d) => [d.sheet, d.noBukti, d.asal, d.ai]), [['JM', 'JU-1', 'Jurnal Umum baris 2-3', true]]);

// kode akun asing -> saran AI hanya ke kode COA yang ada
const asing = I.kodeAsingImport_(cekAi, ctxAi.KAS.akunAktif);
assert.deepStrictEqual(asing, [{ kode: '7701', jumlah: 1, contoh: ['Gaji Karyawan / BEBAN GAJI STAFF'] }]);
const coa = [{ kode: '6105', nama: 'Biaya Gaji' }, { kode: '1101', nama: 'Kas' }];
assert.deepStrictEqual(I.bacaSaranAkunAi_({ saran: [{ dari: '7701', ke: '6105', alasan: 'gaji' }, { dari: '7701', ke: '1101' }, { dari: '8888', ke: '6105' }] }, asing, coa),
  [{ dari: '7701', ke: '6105', nama: 'Biaya Gaji', jumlah: 1, contoh: 'Gaji Karyawan / BEBAN GAJI STAFF', alasan: 'gaji' }]);
assert.deepStrictEqual(I.bacaSaranAkunAi_({ saran: [{ dari: '7701', ke: '9999' }] }, asing, coa), []); // kode karangan AI dibuang
assert.deepStrictEqual(I.bacaSaranAkunAi_(null, asing, coa), []);

console.log('importExcel.test.js OK');
