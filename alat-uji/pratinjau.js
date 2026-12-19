// Pratinjau lokal Index.html: include_ diganti isi file, google.script.run dipalsukan. Pakai: node pratinjau.js <role> <repo> > out.html
const fs = require('fs'), src = process.argv[3] + '/src/', role = process.argv[2];
const { menuUntuk_ } = require(src + 'Menu.js');
let h = fs.readFileSync(src + 'Index.html', 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(src + n + '.html', 'utf8'));
const staf = role === 'Staff';
const info = { sesi: 'x', email: staf ? 'admin.a@contoh.id' : 'pemilik@contoh.id', nama: staf ? 'Admin A' : 'Pemilik', role, pemilik: !staf, menu: menuUntuk_(role) };
const klien = [{ id: 'KL-001', nama: 'dummy', jenis: 'DAGANG', tahun: '2026' }, { id: 'KL-002', nama: 'Mentari Terbit', jenis: 'DAGANG', tahun: '2025' }, { id: 'KL-003', nama: 'CV Jasa', jenis: 'JASA', tahun: '2026' }];
const jawab = {
  sesiSaya: info,
  daftarKlienAktif: klien,
  ringkasanDashboard: staf ? { superAdmin: false, pic: { 'KL-001': 'Admin A' } } : { superAdmin: true, pic: { 'KL-002': 'Admin A', 'KL-003': 'Admin B' }, userAktif: 3, staf: 2, namaPic: ['Admin A', 'Admin B'] },
  ringkasanKlien: { bukti: 5, perubahan: ['November'], bulanInput: 11, bulanProses: 11, tahun: 2026, progres: { final: 4, terakhir: 4 }, bulanLewat: 11 },
  profilSaya: staf ? { nama: 'Admin A', email: 'admin.a@contoh.id', role: 'Staff', pemilik: false, hp: '0812 3456 7890', masuk: '18/12/2026 08.12', pinDiganti: '03/11/2026',
    klien: [{ id: 'KL-002', nama: 'Mentari Terbit', jenis: 'DAGANG', tahun: '2025', sejak: 'Nov 2026', riwayat: [{ pic: 'Admin B', dari: 'Jan 2025', sampai: 'Okt 2026', lama: '1 tahun 10 bulan' }, { pic: 'Admin A', dari: 'Nov 2026', sampai: 'sekarang', lama: '2 bulan' }] },
      { id: 'KL-001', nama: 'dummy', jenis: 'DAGANG', tahun: '2026', sejak: 'Des 2026', riwayat: [{ pic: 'Admin A', dari: 'Des 2026', sampai: 'sekarang', lama: '1 bulan' }] }] }
    : { nama: 'Pemilik', email: 'pemilik@contoh.id', role: 'Super Admin', pemilik: true, hp: '', masuk: '', pinDiganti: '', klien: [] },
  daftarCoa: { superAdmin: !staf, bolehEdit: !staf, staffBolehTambah: false, coa: [{ baris: 2, kode: '1101', nama: 'Kas', kategori: 'Aset Lancar', saldoNormal: 'D', jenis: ['SEMUA'], aktif: true },
    { baris: 3, kode: '5501', nama: 'Penjualan', kategori: 'Pendapatan', saldoNormal: 'K', jenis: ['DAGANG'], aktif: true }, { baris: 4, kode: '6199', nama: 'Lain lama', kategori: 'Beban', saldoNormal: 'D', jenis: ['JASA'], aktif: false }],
    izin: [{ email: 'a@contoh.id', nama: 'Admin A', boleh: true, diubah: '02/12/2026 09.10' }, { email: 'b@contoh.id', nama: 'Admin B', boleh: false, diubah: '' }] },
  aturIzinEditCoa: { superAdmin: true, bolehEdit: true, coa: [], izin: [] },
  daftarBarang: { jenis: 'DAGANG', manufaktur: false, janKunci: true, maks: 499, barang: [{ baris: 2, kode: 'BRG-001', nama: 'Beras 5kg', satuan: 'sak', qty: 10, harga: 60000, nilai: 600000, hargaJual: 70000, aktif: true, jenisItem: '' },
    { baris: 3, kode: 'BRG-002', nama: 'Gula 1kg', satuan: 'pcs', qty: 0, harga: 0, nilai: 0, hargaJual: '', aktif: false, jenisItem: '' }] },
  statusBulan: { jenis: 'DAGANG', tahun: 2026, superAdmin: !staf, bulan: ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'].map((n, i) => ({
    bulan: i + 1, nama: n, periode: i < 3 ? 'Locked' : i < 5 ? 'Final' : 'Draft',
    proses: { status: i === 10 ? 'Ada perubahan setelah diproses' : i === 11 ? 'Belum diproses' : 'Sudah diproses', waktu: '01/12/2026 10.00' },
    penyesuaian: { status: i === 11 ? 'Belum diproses' : 'Sudah diproses' } })) },
  prosesBulan: { jumlahJurnal: 11, noBukti: 'AUTO' }, buatPenyesuaian: { jumlahJurnal: 2 }, ubahStatusPeriode: { status: 'Final' },
  muatLaporan: { draft: false, adaInput: true, periode: 'Tahunan', format: 'Dua Kolom', tahun: 2026, pembanding: [{ id: 'KL-8', tahun: 2025 }, { id: 'KL-7', tahun: 2024 }], cek: [{ cek: 'Neraca seimbang', a: '1.000', b: '1.000', ok: true }, { cek: 'Kas cocok', a: '5', b: '6', ok: false }],
    laporan: [{ tab: 'LABA_RUGI', nama: 'Laba Rugi', judul: ['dummy', 'LAPORAN LABA RUGI', 'Mei 2026'], header: ['Kode', 'Uraian', 'Akumulasi'], baris: [['5501', 'Hasil Penjualan', '5.000'], ['', 'PENJUALAN BERSIH', '5.000'], ['5511', 'Beban Pokok Penjualan', '(3.000)'], ['', 'LABA KOTOR', '2.000']] }] },
  bacaImportCoa: [{ no: 2, kode: '1101', nama: 'Kas', kategori: 'Aset Lancar', saldoNormal: 'D', jenis: ['SEMUA'] },
    { no: 3, kode: '1199', nama: 'Kas Cabang', kategori: 'Aset Lancar', saldoNormal: 'D', jenis: ['DAGANG'] },
    { no: 4, kode: '1199', nama: 'Kas Cabang 2', kategori: 'Aset Lancar', saldoNormal: 'D', jenis: ['DAGANG'] }],
  bacaImportBarang: [{ no: 2, kode: 'BRG-010', nama: 'Teh 1kg', satuan: 'pcs', jenisItem: '', qty: 4, harga: 12000, hargaJual: 15000 },
    { no: 3, kode: 'BRG-001', nama: 'Beras (sudah ada)', satuan: 'sak', jenisItem: '', qty: '', harga: '', hargaJual: '' }],
  simpanProfilSaya: { email: 'x' },
  muatKoreksi: { tahun: 2026, coa: [{ kode: '1130', nama: 'Piutang Usaha' }, { kode: '5501', nama: 'Penjualan' }, { kode: '3344', nama: 'Hutang Biaya' }, { kode: '5511', nama: 'HPP' },
    { kode: '1151', nama: 'Persediaan' }, { kode: '4414', nama: 'PPh Badan' }, { kode: '3392', nama: 'Hutang PPh 29' }, { kode: '7712', nama: 'Beban ATK' }],
    preset: [{ kode: 'OMZET', nama: 'Koreksi Omzet', debet: '1130', kredit: '5501', ket: 'Tambah/kurangi penjualan' }, { kode: 'BEBAN', nama: 'Koreksi Beban', debet: '?', kredit: '3344', ket: 'Beban pilihan' },
      { kode: 'HPP', nama: 'Koreksi HPP', debet: '5511', kredit: '1151', ket: 'HPP' }, { kode: 'PPH_BADAN', nama: 'Taksiran PPh Badan', debet: '4414', kredit: '3392', ket: 'PPh' },
      { kode: 'LAINNYA', nama: 'Koreksi Lainnya', debet: '?', kredit: '?', ket: 'Bebas' }],
    bulan: ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'].map((n, i) => ({ bulan: i + 1, nama: n, periode: i < 3 ? 'Locked' : 'Draft' })) },
  simulasiKoreksi: { idSimulasi: 'S1', url: '#', noBukti: 'AUTO-KF-2026-12-01', banding: [{ nama: 'Penjualan / pendapatan bersih', sebelum: 529840000, sesudah: 539840000 }, { nama: 'PPh Badan terutang', sebelum: 2314730, sesudah: 4514730 }],
    jurnal: [{ akun: '1130', uraian: 'Koreksi Fiskal: Koreksi Omzet Desember - uji', debet: 10000000, kredit: 0 }, { akun: '5501', uraian: 'Koreksi Fiskal: Koreksi Omzet Desember - uji', debet: 0, kredit: 10000000 }] },
  ocrNota: { file: { id: 'F1', nama: 'nota.jpg', url: '#' }, ragu: [], hasil: { jenis_dokumen: 'nota', tanggal: '2026-02-10', nomor: 'KK-010', penjual: { nama: 'Toko A' }, pembeli: { nama: '' }, items: [], dpp: 150000, ppn: 0, diskon: 0, total: 150000, cara_bayar: 'tunai' }, draft: { arah: 'keluar', arahPasti: true, jurnal: { sheet: 'KAS', tanggal: '2026-02-10', noBukti: 'KK-010', pihak: 'Toko A', uraian: 'Beli ATK',
    baris: [{ akun: '1101', debet: 0, kredit: 150000 }, { akun: '5501', debet: 150000, kredit: 0 }], ragu: [] }, register: null } },
  get cekDobel() { return [0, 1].map(function () { return { noSama: false, mirip: [] }; }); },
  muatDataInput: { tahun: 2026, jenis: 'DAGANG', coa: [['1101', 'Kas', 'ASET', 'Kas', 'Debet', 0, 0, 'Aktif'], ['1111', 'Bank', 'ASET', 'Bank', 'Debet', 0, 0, 'Aktif'], ['5501', 'Penjualan', 'PENDAPATAN', '', 'Kredit', 0, 0, 'Aktif']],
    barang: [{ kode: 'BRG-001', nama: 'Semen 50kg', alias: [] }], saran: { KAS: {}, BANK: {}, JM: {}, REGISTER_BELI: {}, REGISTER_JUAL: {} } },
  muatTaxPlan: { tahun: 2026, superAdmin: true, nama: [], belumSiap: ['November', 'Desember'],
    bulan: ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'].map((n, i) => ({ bulan: i + 1, nama: n, periode: 'Draft' })),
    plan: { mulai: { waktu: '2026-12-12T03:15:00Z', oleh: 'admin.a@contoh.id', sebelum: [], logBaris: 5 }, simpan: null },
    perubahan: [{ waktu: '12/12 10.31', oleh: 'Admin A', aksi: 'batal', data: 'JUAL', baris: '12', lama: 'INV-2025-112 25.000.000', baru: '', alasan: 'Tax plan' },
      { waktu: '12/12 10.52', oleh: 'Admin A', aksi: 'ubahAset', data: 'ASET_TETAP', baris: '6', lama: 'Rak | 2026-01-10', baru: 'Rak | 2026-07-10', alasan: 'Tanggal salah input' }] },
  bandingTaxPlan: [{ nama: 'Penjualan / pendapatan bersih', sebelum: 4107870000, sesudah: 4100870000 }, { nama: 'Laba sebelum pajak', sebelum: 161739583, sesudah: 159923333 },
    { nama: 'PPh terutang', sebelum: 20431290, sesudah: 20231530 }],
  muatPembanding: { id: 'KL-8', tahun: 2025, nilai: { '5501|HASIL PENJUALAN': 4000, '|PENJUALAN BERSIH': 4000, '5511|BEBAN POKOK PENJUALAN': -2500, '|LABA KOTOR': 1500 } },
  mintaResetPin: { pesan: 'Jika email terdaftar dan aktif, kode sudah dikirim.' },
  get resetPinDenganKode() { return this.sesiSaya; },
  dataDasar: { tahun: 2026, periode: ['Locked','Draft','Draft','Draft','Draft','Draft','Draft','Draft','Draft','Draft','Draft','Draft'], janKunci: true,
    akun: [{ kode: '2241', nama: 'Akum Inv' }, { kode: '7793', nama: 'Beban Peny' }], kelompokAset: ['Kendaraan', 'Inventaris Kantor'],
    saldo: [{ baris: 2, kode: '1101', nama: 'Kas', kategori: 'Aset', saldoNormal: 'D', saldoAwal: 15000000 }],
    aset: [{ baris: 2, kode: 'AT-001', nama: 'Laptop', kelompok: 'Inventaris Kantor', tgl: '2025-01-01', tarif: 0.25, harga: 24000000, akumAwal: 6000000, akum: '2241', beban: '7793' }],
    jadwal: [{ baris: 2, jenis: 'Amortisasi', uraian: 'Sewa', debet: '7701', kredit: '1171', mulai: '2026-03-01', jumlahBulan: 12, nilai: 12000000, status: 'Aktif' }] },
  get simpanCoaMassal() { return this.daftarCoa; }, simpanUser: { email: 'x' }, resetPin: { email: 'b@contoh.id', pin: '482913' }, pindahPic: {},
  daftarUser: { users: [{ email: 'a@contoh.id', nama: 'Admin A', role: 'Staff', status: 'Aktif', klien: ['KL-002'], sejak: { 'KL-002': '2026-11' }, terkunci: false, gantiPin: false },
    { email: 'b@contoh.id', nama: 'Admin B', role: 'Staff', status: 'Aktif', klien: ['KL-003'], sejak: {}, terkunci: true, gantiPin: true }],
    klien: [{ id: 'KL-001', nama: 'dummy', tahun: '2026' }, { id: 'KL-002', nama: 'Mentari Terbit', tahun: '2025' }, { id: 'KL-003', nama: 'CV Jasa', tahun: '2026' }],
    riwayat: [{ id: 'KL-002', email: 'b@contoh.id', mulai: '01/01/2025', selesai: '31/10/2026', oleh: 'p', masa: { dari: 'Jan 2025', sampai: 'Okt 2026', lama: '1 tahun 10 bulan' } },
      { id: 'KL-002', email: 'a@contoh.id', mulai: '01/11/2026', selesai: '', oleh: 'p', masa: { dari: 'Nov 2026', sampai: 'sekarang', lama: '2 bulan' } }] }, gantiPin: { ...info, sesi: 'baru' },
  ...(global.JAWAB_EKSTRA || {})
};
try { Object.assign(jawab, JSON.parse(fs.readFileSync(__dirname + '/jawab.json', 'utf8'))); } catch (e) {}
const mock = `<script>window.JAWAB=${JSON.stringify(jawab)};window.google={script:{run:(function mk(ok,fail){return new Proxy({},{get:(t,k)=>k==='withSuccessHandler'?f=>mk(f,fail):k==='withFailureHandler'?f=>mk(ok,f):(...a)=>{console.log('run',k);setTimeout(()=>{const j=JAWAB[k];if(j&&j.gagal)fail&&fail(new Error(j.gagal));else ok&&ok(j===undefined?[]:JSON.parse(JSON.stringify(j)));},0)}})})()}};</script>`;
process.stdout.write(h.replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1">' + mock));
