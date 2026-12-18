const src = process.argv[2] + '/src/';
Object.assign(global, require(src + 'Transaksi.js'), require(src + 'ImportExcel.js'), require(src + 'Proses.js'));
const R = require(src + 'RekeningKoran.js');
const coa = [['1101', 'Kas', true], ['1111', 'Bank BCA', true], ['1112', 'Bank Mandiri', true], ['1130', 'Piutang Usaha'], ['1151', 'Persediaan'],
  ['3331', 'Hutang Usaha'], ['5501', 'Penjualan'], ['7712', 'Beban ATK'], ['7761', 'Beban Administrasi Bank'], ['8801', 'Pendapatan Bunga Bank']]
  .map(x => ({ kode: x[0], nama: x[1], kasBank: !!x[2] }));
const saran = { KAS: {}, BANK: { 'kevin leonardi': { pihak: 'Kevin Leonardi', noBukti: 'BK-3', baris: [{ akun: '7712', sisi: 'D' }, { akun: '1111', sisi: 'K' }] } }, JM: {}, REGISTER_BELI: {}, REGISTER_JUAL: {} };
const rek = R.normRekening_({ bank: 'BCA', no_rekening: '123-456-7890', saldo_awal: 395000, saldo_akhir: 2316605.62, baris: [
  { tanggal: '2026-02-10', uraian: 'SETORAN TUNAI', masuk: 6500000, saldo: 6895000 },
  { tanggal: '2026-02-15', uraian: 'TRSF E-BANKING', pihak: 'Kevin Leonardi', keluar: 50000, saldo: 6845000 },
  { tanggal: '2026-02-26', uraian: 'SETORAN TUNAI', masuk: 55000000, saldo: 61845000 },
  { tanggal: '2026-02-26', uraian: 'TRSF E-BANKING', pihak: 'Riki Topas', keluar: 88327500, saldo: -26482500 },
  { tanggal: '2026-02-28', uraian: 'BIAYA ADM', keluar: 30000, saldo: -26512500 },
  { tanggal: '2026-02-28', uraian: 'BUNGA', masuk: 3232.02, saldo: -26509267.98 },
  { tanggal: '2026-03-05', uraian: 'TRSF DARI TOKO MAKMUR', pihak: 'Toko Makmur', masuk: 28825873.6, saldo: 2316605.62 }]
  .concat(Array.from({ length: 18 }, (_, i) => ({ tanggal: '2026-03-' + String(6 + i).padStart(2, '0'), uraian: 'BIAYA ADM', keluar: 0, saldo: null }))) });
const tercatat = [{ ref: 'BANK BM-01', arah: 'masuk', nilai: 55000000, nilaiBersih: 55000000, tanggal: '2026-02-26' }];
const terbuka = [{ ref: 'Register Beli PB-087', sheet: 'REGISTER_BELI', arah: 'keluar', nilai: 88327500, nilaiBersih: 88327500, tanggal: '2026-01-20', pihak: 'Riki Topas' }];
const ab = R.akunBank_(rek, coa);
const baris = R.usulRekening_(rek.baris, { coa, akunBank: ab, tahun: 2026, saran, adaJual: true, adaBeli: true, terpakai: {}, tercatat, terbuka });
// tambahan 18 baris kecil supaya halaman 2 terlihat
for (let i = 0; i < 18; i++) {
  const b = R.usulRekening_([{ tanggal: '2026-03-' + String(6 + i).padStart(2, '0'), uraian: 'BIAYA ADM', pihak: null, arah: 'keluar', nilai: 1000 + i, saldo: null }],
    { coa, akunBank: ab, tahun: 2026, saran, adaJual: true, adaBeli: true, terpakai: {}, tercatat: [], terbuka: [] })[0];
  baris.push(b);
}
const jawab = {
  ocrRekening: { file: { id: 'F9', nama: 'rekkor-feb.pdf', url: '#' }, sisaKuota: 40, cekSaldo: R.cekSaldo_(rek), baris,
    rekening: { bank: 'BCA', noRekening: '123-456-7890', pemilik: 'dummy', periode: '2026-02-01 s.d. 2026-03-31' },
    akunBank: { akun: ab.akun, pasti: ab.pasti, nama: 'Bank BCA', akunRegister: '1111' } },
  muatDataInput: { tahun: 2026, jenis: 'DAGANG', coa, barang: [{ kode: 'BRG-1', nama: 'Beras' }], saran },
  cekDobel: Array.from({ length: 30 }, () => ({ noSama: false, mirip: [] }))
};
require('fs').writeFileSync(__dirname + '/jawab.json', JSON.stringify(jawab));
console.log(baris.length, baris.map(b => b.tujuan).slice(0, 7).join(' | '), ab);
