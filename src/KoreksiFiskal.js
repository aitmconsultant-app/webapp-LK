/**
 * Tahap 2.3 - Koreksi fiskal & simulasi. Data mentah tidak pernah diubah: koreksi = jurnal baru di JM
 * (No_Bukti AUTO-KF-..., Sumber "KOREKSI FISKAL", uraian diawali "Koreksi Fiskal:").
 * - Preset: pengguna cukup isi nilai (+ tambah, - kurangi) & alasan; akun "?" dipilih pengguna dari COA.
 * - Simulasi: salinan file klien di subfolder _SIMULASI (folder klien), koreksi disuntikkan ke salinan,
 *   angka Sebelum vs Sesudah dibaca dari LABA_RUGI & REKON_FISKAL (periode Tahunan). File asli tidak disentuh.
 * - Terapkan & Kunci: jurnal yang sama ditulis ke file asli, _LOG, periode -> Locked, salinan ke Trash.
 *   Sidik koreksi disimpan di deskripsi salinan; bila koreksi diubah setelah simulasi, wajib simulasi ulang.
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/koreksiFiskal.test.js.
 */
var FOLDER_SIMULASI = '_SIMULASI';
var SUMBER_KF = 'KOREKSI FISKAL';
// shortcut: akun preset tetap (COA template). Pindah ke _CONFIG bila klien butuh akun lain; "Koreksi Lainnya" menutup sisanya.
var PRESET_KOREKSI = {
  OMZET: { nama: 'Koreksi Omzet', debet: '1130', kredit: '5501', ket: 'Tambah (+) / kurangi (-) penjualan/pendapatan; lawan Piutang Usaha.' },
  BEBAN: { nama: 'Koreksi Beban', debet: '?', kredit: '3344', ket: 'Tambah (+) / kurangi (-) akun beban pilihan; lawan Hutang Biaya.' },
  HPP: { nama: 'Koreksi HPP', debet: '5511', kredit: '1151', ket: 'Tambah (+) / kurangi (-) HPP; lawan Persediaan (modul Dagang).' },
  PPH_BADAN: { nama: 'Taksiran PPh Badan', debet: '4414', kredit: '3392', ket: 'Catat (+) / kurangi (-) taksiran PPh Badan; lawan Hutang PPh 29.' },
  LAINNYA: { nama: 'Koreksi Lainnya', debet: '?', kredit: '?', ket: 'Pilih sendiri akun debet & kredit.' }
};
// [tab, kolom 0-based, label baris (awal teks kolom B), nama tampil]. LABA_RUGI kolom D = akumulasi; REKON_FISKAL kolom C.
var ANGKA_BANDING = [
  ['LABA_RUGI', 3, ['PENJUALAN BERSIH', 'PENDAPATAN JASA BERSIH'], 'Penjualan / pendapatan bersih'],
  ['LABA_RUGI', 3, ['LABA SEBELUM PAJAK'], 'Laba sebelum pajak (komersial)'],
  ['REKON_FISKAL', 2, ['Laba Kena Pajak (Fiskal)'], 'Laba kena pajak (fiskal)'],
  ['REKON_FISKAL', 2, ['PPh Badan Terutang'], 'PPh Badan terutang'],
  ['REKON_FISKAL', 2, ['Kurang / (Lebih) Bayar'], 'PPh 29 kurang / (lebih) bayar'],
  ['LABA_RUGI', 3, ['LABA BERSIH SETELAH PAJAK'], 'Laba bersih setelah pajak']
];

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function muatKoreksi(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const cfg = bacaConfig_(ss);
  const bulan = [];
  for (let m = 1; m <= 12; m++) bulan.push({ bulan: m, nama: NAMA_BULAN[m - 1], periode: statusPeriode_(cfg, m) });
  return {
    tahun: tahunBuku_(ss), bulan: bulan, coa: bacaCoa_(ss).aktif,
    preset: Object.keys(PRESET_KOREKSI).map(function (k) { return Object.assign({ kode: k }, PRESET_KOREKSI[k]); })
  };
}

function simulasiKoreksi(sesi, idKlien, bulan, daftar) {
  wajibAkses(sesi, idKlien);
  const r = klienRow_(idKlien);
  const ss = bukaKlien_(idKlien);
  const k = siapkanKoreksi_(ss, bulan, daftar);
  const folder = folderSimulasi_(r);
  const lama = folder.getFiles();
  while (lama.hasNext()) lama.next().setTrashed(true); // satu simulasi aktif per klien
  const waktu = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyyMMdd-HHmmss');
  const file = DriveApp.getFileById(ss.getId()).makeCopy('_SIMULASI_' + r[1] + '_' + NAMA_BULAN[k.m - 1] + '_' + waktu, folder);
  file.setDescription(k.sidik);
  const salinan = SpreadsheetApp.openById(file.getId());
  salinan.getSheetByName('PROFIL').getRange('B16:B17').setValues([['Tahunan'], ['Dua Kolom']]);
  SpreadsheetApp.flush();
  const sebelum = bacaBanding_(salinan);
  tulisKoreksi_(salinan, k);
  SpreadsheetApp.flush();
  const sesudah = bacaBanding_(salinan);
  return {
    idSimulasi: file.getId(), url: file.getUrl(), noBukti: k.noBukti, jurnal: k.jurnal,
    banding: ANGKA_BANDING.map(function (a, i) { return { nama: a[3], sebelum: sebelum[i], sesudah: sesudah[i] }; })
  };
}

function terapkanKoreksi(sesi, idKlien, bulan, daftar, idSimulasi) {
  const u = wajibAktif_(sesi);
  const email = wajibAkses(sesi, idKlien);
  const r = klienRow_(idKlien);
  const ss = bukaKlien_(idKlien);
  const folder = folderSimulasi_(r);
  let file;
  try { file = DriveApp.getFileById(String(idSimulasi || '')); } catch (e) { file = null; }
  if (!file || file.isTrashed() || !file.getParents().hasNext() || file.getParents().next().getId() !== folder.getId()) {
    throw new Error('Salinan simulasi tidak ditemukan. Jalankan Simulasi dulu.');
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const k = siapkanKoreksi_(ss, bulan, daftar);
    if (file.getDescription() !== k.sidik) throw new Error('Koreksi berubah sejak simulasi terakhir. Jalankan Simulasi ulang sebelum menerapkan.');
    tulisKoreksi_(ss, k);
    catatLog_(ss, email, 'koreksi fiskal', 'JM', k.noBukti, '', JSON.stringify(k.jurnal), 'Bulan ' + k.m + ' (simulasi ' + file.getName() + ')');
    gantiStatus_(ss, email, k.m, 'Locked', '', u.role === 'Super Admin');
    SpreadsheetApp.flush();
    file.setTrashed(true);
    return { noBukti: k.noBukti, jumlahJurnal: k.jurnal.length, bulan: k.m };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- akses spreadsheet

/** Validasi + nomor bukti berikutnya; dipakai simulasi & terapkan agar hasilnya identik. */
function siapkanKoreksi_(ss, bulan, daftar) {
  const m = Number(bulan);
  if (!(m >= 1 && m <= 12 && m === Math.floor(m))) throw new Error('Bulan tidak valid.');
  wajibTerbuka_(bacaConfig_(ss), [m]);
  const tahun = tahunBuku_(ss);
  const jurnal = jurnalKoreksi_(daftar, bacaCoa_(ss).set, NAMA_BULAN[m - 1] + ' ' + tahun);
  const isi = bacaIsi_(ss.getSheetByName('JM'));
  const noBukti = noBuktiKoreksi_(isi.map(function (x) { return x[2]; }), tahun, m);
  return { m: m, tahun: tahun, noBukti: noBukti, jurnal: jurnal, sidik: sidikKoreksi_(m, jurnal) };
}

function tulisKoreksi_(ss, k) {
  const jm = ss.getSheetByName('JM');
  const tgl = Utilities.parseDate(akhirBulan_(k.tahun, k.m), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  const rows = k.jurnal.map(function (j, i) {
    return ['AUTO-' + k.noBukti.slice(5) + '-' + (i + 1), tgl, teksAman_(k.noBukti), teksAman_(j.akun), null,
      teksAman_(j.uraian), j.debet || '', j.kredit || '', 'Aktif', SUMBER_KF, '', '', ''];
  });
  rencanaSlot_(bacaIsi_(jm), k.noBukti, rows.length, INPUT_MAX_ROW).tulis
    .forEach(function (baris, i) { tulisBaris_(jm, baris, [rows[i]], LAYOUT.JM.rumus); });
}

function folderSimulasi_(r) {
  const induk = DriveApp.getFolderById(String(r[6]));
  const ada = induk.getFoldersByName(FOLDER_SIMULASI);
  return ada.hasNext() ? ada.next() : induk.createFolder(FOLDER_SIMULASI);
}

function bacaBanding_(ss) {
  const isi = {};
  return ANGKA_BANDING.map(function (a) {
    if (!(a[0] in isi)) { const sh = ss.getSheetByName(a[0]); isi[a[0]] = sh ? sh.getDataRange().getValues() : []; }
    return ambilAngka_(isi[a[0]], a[2], a[1]);
  });
}

function sidikKoreksi_(m, jurnal) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify({ m: m, j: jurnal }), Utilities.Charset.UTF_8));
}

// ---------------------------------------------------------------- logika murni

/**
 * daftar: [{preset, nilai, alasan, debet?, kredit?}] -> baris jurnal berpasangan (debet lalu kredit per koreksi).
 * Nilai negatif membalik sisi debet/kredit preset. Akun "?" diambil dari pilihan pengguna.
 */
function jurnalKoreksi_(daftar, akunAktif, bln) {
  if (!Array.isArray(daftar) || !daftar.length) throw new Error('Isi minimal satu koreksi.');
  if (daftar.length > 50) throw new Error('Maksimal 50 koreksi sekali simulasi.');
  const out = [];
  daftar.forEach(function (x, i) {
    const ke = 'Koreksi ke-' + (i + 1) + ': ';
    const p = PRESET_KOREKSI[x && x.preset];
    if (!p) throw new Error(ke + 'pilih jenis koreksi.');
    const n = Number(x.nilai), v = Math.round(Math.abs(n) * 100) / 100; // bulatkan nilai mutlak: Math.round(-x.5) bias ke atas
    if (!isFinite(v) || v === 0) throw new Error(ke + 'nilai harus angka selain 0 (negatif = mengurangi).');
    const alasan = String(x.alasan || '').trim();
    if (!alasan) throw new Error(ke + 'alasan wajib diisi.');
    const ambil = function (tetap, pilih) { return tetap === '?' ? String(pilih || '').trim().split(' ')[0] : tetap; };
    let d = ambil(p.debet, x.debet), k = ambil(p.kredit, x.kredit);
    if (!d || !k) throw new Error(ke + 'pilih akun ' + (!d ? 'debet' : 'kredit') + '.');
    if (d === k) throw new Error(ke + 'akun debet dan kredit tidak boleh sama.');
    [d, k].forEach(function (a) { if (!akunAktif[a]) throw new Error(ke + 'akun ' + a + ' belum ada atau nonaktif di COA klien.'); });
    if (n < 0) { const t = d; d = k; k = t; }
    const uraian = 'Koreksi Fiskal: ' + p.nama + ' ' + bln + ' - ' + alasan;
    out.push({ akun: d, uraian: uraian, debet: v, kredit: 0 }, { akun: k, uraian: uraian, debet: 0, kredit: v });
  });
  return out;
}

/** AUTO-KF-{tahun}-{mm}-{urut 2 digit}; urut = nomor terbesar bulan itu + 1. */
function noBuktiKoreksi_(daftarNo, tahun, m) {
  const awal = 'AUTO-KF-' + tahun + '-' + ('0' + m).slice(-2) + '-';
  const maks = daftarNo.reduce(function (t, n) {
    const s = String(n).trim().replace(/^'/, '').toUpperCase();
    return s.indexOf(awal) === 0 ? Math.max(t, +s.slice(awal.length) || 0) : t;
  }, 0);
  return awal + ('0' + (maks + 1)).slice(-2);
}

/** Nilai kolom `kol` pada baris pertama yang kolom B diawali salah satu label (abaikan besar-kecil). null bila tidak ada. */
function ambilAngka_(isi, label, kol) {
  const cari = label.map(function (l) { return l.toUpperCase(); });
  for (let i = 0; i < isi.length; i++) {
    const b = String(isi[i][1] || '').trim().toUpperCase();
    if (cari.some(function (l) { return b.indexOf(l) === 0; })) return Number(isi[i][kol]) || 0;
  }
  return null;
}

if (typeof module !== 'undefined') {
  module.exports = { jurnalKoreksi_: jurnalKoreksi_, noBuktiKoreksi_: noBuktiKoreksi_, ambilAngka_: ambilAngka_, PRESET_KOREKSI: PRESET_KOREKSI };
}
