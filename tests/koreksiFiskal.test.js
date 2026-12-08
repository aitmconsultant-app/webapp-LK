// Jalankan: node tests/koreksiFiskal.test.js
const assert = require('assert');
const K = require('../src/KoreksiFiskal.js');
const aktif = { 1130: 1, 5501: 1, 3344: 1, 7753: 1, 4414: 1, 3392: 1 };
const bln = 'Desember 2026';

// omzet +: D piutang / K penjualan; uraian bertanda Koreksi Fiskal
let j = K.jurnalKoreksi_([{ preset: 'OMZET', nilai: '1500000', alasan: 'Penjualan belum dicatat' }], aktif, bln);
assert.deepStrictEqual(j.map((x) => [x.akun, x.debet, x.kredit]), [['1130', 1500000, 0], ['5501', 0, 1500000]]);
assert.strictEqual(j[0].uraian, 'Koreksi Fiskal: Koreksi Omzet Desember 2026 - Penjualan belum dicatat');

// nilai negatif membalik sisi; akun "?" dari pilihan (teks "kode nama" juga diterima)
j = K.jurnalKoreksi_([{ preset: 'BEBAN', nilai: -250000.555, alasan: 'Entertainment tanpa nominatif', debet: '7753 BEBAN ENTERTAINMENT' }], aktif, bln);
assert.deepStrictEqual(j.map((x) => [x.akun, x.debet, x.kredit]), [['3344', 250000.56, 0], ['7753', 0, 250000.56]]);

// validasi
const err = (d, re) => assert.throws(() => K.jurnalKoreksi_(d, aktif, bln), re);
err([], /minimal satu/);
err([{ preset: 'X', nilai: 1, alasan: 'a' }], /pilih jenis/);
err([{ preset: 'OMZET', nilai: 0, alasan: 'a' }], /selain 0/);
err([{ preset: 'OMZET', nilai: 'abc', alasan: 'a' }], /selain 0/);
err([{ preset: 'OMZET', nilai: 5, alasan: '  ' }], /alasan wajib/);
err([{ preset: 'BEBAN', nilai: 5, alasan: 'a' }], /pilih akun debet/);
err([{ preset: 'LAINNYA', nilai: 5, alasan: 'a', debet: '3344', kredit: '3344' }], /tidak boleh sama/);
err([{ preset: 'HPP', nilai: 5, alasan: 'a' }], /akun 5511 belum ada/);

// nomor bukti: urut lanjut per bulan, bulan/tahun lain diabaikan
assert.strictEqual(K.noBuktiKoreksi_(['KAS-1', "'AUTO-KF-2026-12-01", 'AUTO-KF-2026-12-03', 'AUTO-KF-2026-11-09'], 2026, 12), 'AUTO-KF-2026-12-04');
assert.strictEqual(K.noBuktiKoreksi_([], 2026, 3), 'AUTO-KF-2026-03-01');

// angka banding dibaca berdasarkan label kolom B
const lr = [['', 'PENDAPATAN JASA BERSIH', 0, 900], ['', 'LABA SEBELUM PAJAK', 0, 400]];
assert.strictEqual(K.ambilAngka_(lr, ['PENJUALAN BERSIH', 'PENDAPATAN JASA BERSIH'], 3), 900);
assert.strictEqual(K.ambilAngka_(lr, ['Laba sebelum pajak'], 3), 400);
assert.strictEqual(K.ambilAngka_(lr, ['TIDAK ADA'], 3), null);
console.log('koreksiFiskal.test.js OK');
