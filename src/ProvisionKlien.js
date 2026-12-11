/**
 * Tahap 1.4 - Buat klien baru otomatis (dipanggil dari form "Klien" di WebApp).
 * Syarat: setupAwal() sudah dijalankan, dan 3 template sudah ada sebagai Google Sheets
 * di folder 01_TEMPLATE dengan nama persis: "Modul_Dagang", "Modul_Jasa", "Modul_Manufaktur".
 */
var JENIS_USAHA_VALID = ['DAGANG', 'JASA', 'MANUFAKTUR'];
var FORMAT_LAPORAN_VALID = ['Dua Kolom', 'Bulan Ini'];
// Isian PROFIL yang diisi dari web: nama field form -> baris kolom B tab PROFIL.
var PROFIL_BARIS = { id: 2, nama: 3, npwp: 4, nppkp: 5, alamat: 6, kota: 7, telepon: 8, klu: 9, jenisUsaha: 10, tglPengukuhan: 11,
  tahun: 12, penandatangan: 13, jabatan: 14, kotaTglTtd: 15, periode: 16, format: 17, tarif: 18,
  kodePos: 27, bidangUsaha: 28, namaKuasa: 29, jabatanKuasa: 30 };
var BULAN_UPPER_ = '"JANUARI","FEBRUARI","MARET","APRIL","MEI","JUNI","JULI","AGUSTUS","SEPTEMBER","OKTOBER","NOVEMBER","DESEMBER"';
// Baris 27..40 PROFIL. Harus sama dengan PROFIL_TAMBAHAN di template/build_all_templates.py.
var PROFIL_TAMBAHAN = [
  ['Kode_Pos', '', 'Kode pos (5 digit)'],
  ['Bidang_Usaha', '', 'Uraian usaha, misal: Perdagangan eceran bahan pokok'],
  ['Nama_Kuasa', '', 'Nama kuasa (opsional)'],
  ['Jabatan_Kuasa', '', 'Jabatan kuasa (opsional)'],
  ['Bulan_Tahun_Buku', '="01 - 12"', 'Bulan awal - akhir tahun buku (template memakai tahun kalender)'],
  ['Label_Tahun_Buku', '="JANUARI S/D DESEMBER "&B12', 'Rumus otomatis'],
  ['Per_Tahun_Ini', '=B20', 'Rumus otomatis: 31 Desember tahun buku'],
  ['Per_Tahun_Lalu', '=DATE(B12-1,12,31)', 'Rumus otomatis: 31 Desember tahun lalu'],
  ['Tahun_Ini', '=B12', 'Rumus otomatis'],
  ['Tahun_Lalu', '=B12-1', 'Rumus otomatis'],
  ['Per_Bulan_Ini', '=DAY(B23)&" "&CHOOSE(B21,' + BULAN_UPPER_ + ')&" "&B12', 'Rumus otomatis: akhir periode laporan'],
  ['Label_Periode_Bulan_Ini', '="PERIODE JANUARI S/D "&CHOOSE(B21,' + BULAN_UPPER_ + ')&" "&B12', 'Rumus otomatis'],
  ['Per_Bulan_Berjalan_Aktiva', '=EOMONTH(B23,-1)', 'Rumus otomatis: akhir bulan sebelum periode laporan (kolom pembanding neraca)'],
  ['Per_Tahun_Lalu_Aktiva', '=DATE(B12-1,12,31)', 'Rumus otomatis: 31 Desember tahun lalu']
];

function buatKlienBaru(sesi, form) {
  // 1) Semua user aktif boleh membuat klien (hapus & ubah penugasan tetap Super Admin). Validasi form.
  const pembuat = wajibAktif_(sesi), email = pembuat.email;
  const props = PropertiesService.getScriptProperties();
  const masterAdminId = props.getProperty('MASTER_ADMIN_ID');
  const templateFolderId = props.getProperty('FOLDER_ID_01_TEMPLATE');
  const klienFolderId = props.getProperty('FOLDER_ID_02_KLIEN');
  if (!masterAdminId || !templateFolderId || !klienFolderId) {
    throw new Error('Sistem belum disiapkan. Jalankan setupAwal() dari editor Apps Script terlebih dahulu.');
  }
  const masterAdmin = SpreadsheetApp.openById(masterAdminId);
  const klienSheet = masterAdmin.getSheetByName('KLIEN');
  const data = validasiKlien_(form, klienSheet.getDataRange().getValues());

  // 2) Kunci supaya dua klik/dua tab tidak membuat klien dobel.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new Error('Sedang ada proses pembuatan klien lain. Tunggu sebentar lalu coba lagi.');
  }
  let salinan = null;
  try {
    // Cek ulang duplikat di dalam kunci: bisa saja klien sama baru tercatat saat kita menunggu.
    validasiKlien_(form, klienSheet.getDataRange().getValues());

    // 3) Folder 02_KLIEN/{Nama}_{NPWP}/{Tahun} + subfolder Nota.
    const folderKlien = getOrCreateFolder_(DriveApp.getFolderById(klienFolderId), data.nama + '_' + data.npwp);
    const folderTahun = getOrCreateFolder_(folderKlien, String(data.tahun));
    getOrCreateFolder_(folderTahun, 'Nota');

    // 4) Duplikasi template sesuai jenis usaha.
    const namaTemplate = 'Modul_' + data.jenis.charAt(0) + data.jenis.slice(1).toLowerCase();
    const templates = DriveApp.getFolderById(templateFolderId).getFilesByName(namaTemplate);
    if (!templates.hasNext()) {
      throw new Error('Template "' + namaTemplate + '" tidak ditemukan di folder 01_TEMPLATE. Unggah template tersebut sebagai Google Sheet terlebih dahulu.');
    }
    salinan = templates.next().makeCopy(data.nama + ' - ' + data.jenis + ' - ' + data.tahun, folderTahun);

    // 5) Isi PROFIL + COA relevan dari MASTER_COA.
    const idKlien = 'KLN-' + new Date().getTime();
    const ss = SpreadsheetApp.openById(salinan.getId());
    ss.setSpreadsheetTimeZone('Asia/Jakarta'); // salinan mewarisi zona template; tanggal & jam dibaca di zona sheet
    tulisProfil_(ss, idKlien, data);
    const jumlahCoa = isiCoaDariMaster_(ss, masterAdmin, data.jenis);
    pasangProteksi_(ss, emailPemilik_(masterAdmin));

    // 6) Catat di KLIEN dan _LOG.
    klienSheet.appendRow([idKlien, teksAman_(data.nama), "'" + data.npwp, data.jenis, data.tahun,
      salinan.getId(), folderTahun.getId(), 'Aktif', email, new Date()]);
    hapusCacheKlien_();
    // Staf langsung jadi PIC klien buatannya; tanpa ini klien tidak muncul di daftarnya.
    if (pembuat.role !== 'Super Admin') {
      const users = usersSheet_(masterAdmin), u = cariUser_(users.getDataRange().getValues(), email);
      const klienBaru = u.klien.concat(idKlien);
      users.getRange(u.baris, 5).setValue(teksKlien_(klienBaru, u.sejak, bulanIni_()));
      catatRiwayat_(masterAdmin, email, u.klien, u.sejak, klienBaru, email);
    }
    masterAdmin.getSheetByName('_LOG').appendRow([new Date(), email, 'buatKlienBaru', data.nama, '', idKlien,
      'Klien baru dari template ' + namaTemplate + ' (' + jumlahCoa + ' akun dari MASTER_COA)']);
    SpreadsheetApp.flush();

    // Self-check: baris KLIEN benar-benar tersimpan sebelum klaim sukses.
    if (klienSheet.getRange(klienSheet.getLastRow(), 1).getValue() !== idKlien) {
      throw new Error('Data klien gagal dicatat ke sheet KLIEN di MASTER_ADMIN.');
    }

    // 7) Data untuk pesan sukses + tombol "Buka klien".
    return { idKlien: idKlien, nama: data.nama, url: salinan.getUrl(), folderUrl: folderTahun.getUrl() };
  } catch (e) {
    // Buang salinan setengah jadi agar percobaan ulang tidak meninggalkan file ganda (folder dipakai ulang).
    if (salinan) { try { salinan.setTrashed(true); } catch (ignore) {} }
    throw new Error('Gagal membuat klien: ' + e.message);
  } finally {
    lock.releaseLock();
  }
}

/** Halaman Klien: semua klien terdaftar (termasuk nonaktif), urut nama. */
function daftarKlien(sesi) {
  const u = wajibAktif_(sesi);
  return klienRows_().filter(function (r) { return String(r[0]).trim() && bolehKlien_(u, r[0]); }).map(function (r) {
    return { id: String(r[0]), nama: String(r[1]), npwp: String(r[2]).replace(/^'/, ''), jenis: String(r[3]),
      tahun: String(r[4]), status: String(r[7] || 'Aktif') };
  }).sort(function (a, b) { return a.nama.localeCompare(b.nama, 'id') || a.tahun.localeCompare(b.tahun); });
}

/** Profil klien untuk halaman Klien: data form + nilai tampil (termasuk rumus otomatis) kolom B baris 1..40. */
function ambilProfilKlien(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const sh = sheetProfil_(ss);
  if (pastikanProfil_(sh)) SpreadsheetApp.flush(); // klien lama: tambahkan baris 27..40 dulu
  const rg = sh.getRange('B1:B40'), v = rg.getValues().map(function (r) { return r[0]; });
  const tz = ss.getSpreadsheetTimeZone();
  v.forEach(function (x, i) { if (x instanceof Date) v[i] = Utilities.formatDate(x, tz, 'yyyy-MM-dd'); });
  return { form: profilKeForm_(v), tampil: rg.getDisplayValues().map(function (r) { return r[0]; }), url: ss.getUrl() };
}

/** Simpan perubahan profil. Jenis usaha & tahun buku tidak bisa diubah (menentukan template dan folder). */
function simpanProfilKlien(sesi, idKlien, form) {
  const email = wajibAkses(sesi, idKlien); // staf: hanya klien yang ia pegang
  const masterAdmin = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID'));
  const klienSheet = masterAdmin.getSheetByName('KLIEN');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = klienSheet.getDataRange().getValues();
    let i = 0;
    for (let k = 1; k < rows.length; k++) if (String(rows[k][0]) === String(idKlien)) i = k;
    if (!i) throw new Error('Klien tidak ditemukan. Muat ulang daftar klien.');
    const r = rows[i];
    const data = validasiKlien_(Object.assign({}, form, { jenisUsaha: r[3], tahun: r[4] }), rows, String(idKlien));
    const ss = bukaKlien_(idKlien);
    tulisProfil_(ss, String(idKlien), data);
    klienSheet.getRange(i + 1, 2, 1, 2).setValues([[teksAman_(data.nama), "'" + data.npwp]]);
    hapusCacheKlien_();
    if (String(r[1]) !== data.nama) DriveApp.getFileById(String(r[5])).setName(data.nama + ' - ' + data.jenis + ' - ' + data.tahun);
    masterAdmin.getSheetByName('_LOG').appendRow([new Date(), email, 'simpanProfilKlien', data.nama, '', String(idKlien), 'Profil klien diperbarui dari WebApp']);
    SpreadsheetApp.flush();
    return { idKlien: String(idKlien), nama: data.nama };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Hapus klien salah input: spreadsheet & folder tahunnya (berisi Nota & export) ke Trash Drive (bisa dipulihkan 30 hari),
 * folder klien ikut ke Trash bila kosong, baris KLIEN dihapus. ID klien berbasis waktu, jadi hapus baris aman.
 * konfirmasiNama harus sama dengan nama klien supaya tidak terhapus karena salah klik.
 */
function hapusKlien(sesi, idKlien, konfirmasiNama) {
  const email = wajibRole(sesi, 'Super Admin');
  const masterAdmin = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID'));
  const klienSheet = masterAdmin.getSheetByName('KLIEN');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = klienSheet.getDataRange().getValues();
    let i = 0;
    for (let k = 1; k < rows.length; k++) if (String(rows[k][0]) === String(idKlien)) i = k;
    if (!i) throw new Error('Klien tidak ditemukan. Muat ulang daftar klien.');
    const r = rows[i], nama = String(r[1]).replace(/^'/, '').trim();
    if (String(konfirmasiNama || '').trim() !== nama) throw new Error('Nama konfirmasi tidak sama dengan "' + nama + '". Klien tidak dihapus.');
    // Lepas dari PIC dulu: ID yang tertinggal di USERS membuat simpanUser menolak "Klien tidak dikenal".
    gantiPic_(masterAdmin, String(idKlien), '', email);
    const catatan = [];
    try { DriveApp.getFileById(String(r[5])).setTrashed(true); } catch (e) { catatan.push('spreadsheet tidak ditemukan'); }
    try {
      const folderTahun = DriveApp.getFolderById(String(r[6]));
      const induk = folderTahun.getParents();
      folderTahun.setTrashed(true);
      if (induk.hasNext()) {
        const fk = induk.next();
        if (fk.getId() !== PropertiesService.getScriptProperties().getProperty('FOLDER_ID_02_KLIEN') &&
            !fk.getFiles().hasNext() && !fk.getFolders().hasNext()) fk.setTrashed(true);
      }
    } catch (e) { catatan.push('folder tidak ditemukan'); }
    klienSheet.deleteRow(i + 1);
    hapusCacheKlien_();
    masterAdmin.getSheetByName('_LOG').appendRow([new Date(), email, 'hapusKlien', nama, '', String(idKlien),
      'Klien dihapus; spreadsheet ' + r[5] + ' & folder ' + r[6] + ' ke Trash' + (catatan.length ? ' (' + catatan.join(', ') + ')' : '')]);
    SpreadsheetApp.flush();
    return { nama: nama };
  } finally {
    lock.releaseLock();
  }
}

/** Jalankan sekali dari editor: tambahkan baris PROFIL 27..40 ke template Google Sheet dan semua klien terdaftar. */
function perbaruiProfilSemua() {
  wajibPemilik();
  const it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID_01_TEMPLATE')).getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) {
    const f = it.next();
    Logger.log('Template ' + f.getName() + ': ' + (pastikanProfil_(sheetProfil_(SpreadsheetApp.openById(f.getId()))) ? 'diperbarui' : 'sudah sesuai'));
  }
  klienRows_().filter(function (r) { return String(r[5]).trim(); }).forEach(function (r) {
    try { Logger.log('Klien ' + r[1] + ': ' + (pastikanProfil_(sheetProfil_(SpreadsheetApp.openById(String(r[5])))) ? 'diperbarui' : 'sudah sesuai')); }
    catch (e) { Logger.log('Klien ' + r[1] + ': GAGAL - ' + e.message); }
  });
}

/**
 * Tahap 2.1 - Perlindungan sheet: tab laporan, rumus, _LOG, _CONFIG hanya bisa diedit pemilik.
 * WebApp berjalan sebagai pemilik, jadi script tetap bisa menulis _LOG/_CONFIG; staf tidak punya akses file sama sekali.
 */
var TAB_DILINDUNGI = ['KK_NRC', 'HPP', 'HPP_PRODUKSI', 'BEBAN', 'LABA_RUGI', 'EKUITAS', 'NERACA', 'MUTASI_KAS', 'REKON_FISKAL', 'CALK', 'CEK_KESEHATAN',
  '_LOG', '_CONFIG'];
var DESK_LOG = 'WebApp LK: _LOG hanya boleh ditambah oleh sistem, jangan diubah.';

/** Jalankan dari editor (sekali, dan setelah template diganti): pasang perlindungan di semua template & file klien. */
function pasangProteksiSemua() {
  const pemilik = wajibPemilik();
  const it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID_01_TEMPLATE')).getFilesByType(MimeType.GOOGLE_SHEETS);
  while (it.hasNext()) {
    const f = it.next();
    Logger.log('Template ' + f.getName() + ': ' + pasangProteksi_(SpreadsheetApp.openById(f.getId()), pemilik) + ' tab dilindungi');
  }
  klienRows_().filter(function (r) { return String(r[5]).trim(); }).forEach(function (r) {
    try { Logger.log('Klien ' + r[1] + ': ' + pasangProteksi_(SpreadsheetApp.openById(String(r[5])), pemilik) + ' tab dilindungi'); }
    catch (e) { Logger.log('Klien ' + r[1] + ': GAGAL - ' + e.message); }
  });
}

/** Idempoten: perlindungan lama milik tab yang sama dipakai ulang (termasuk yang dulu hanya peringatan). */
function pasangProteksi_(ss, pemilik) {
  const ada = {};
  ss.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { ada[p.getRange().getSheet().getName()] = p; });
  let n = 0;
  TAB_DILINDUNGI.forEach(function (nama) {
    const sh = ss.getSheetByName(nama);
    if (!sh) return;
    const p = (ada[nama] || sh.protect()).setDescription('WebApp LK: hanya pemilik yang boleh mengubah.').setWarningOnly(false);
    p.addEditor(pemilik);
    p.removeEditors(p.getEditors().filter(function (u) { return u.getEmail().toLowerCase() !== pemilik; }));
    if (p.canDomainEdit()) p.setDomainEdit(false);
    n++;
  });
  // _LOG hanya ditambah lewat script: proteksi di atas tidak berlaku bagi pemilik, jadi pemilik pun diberi peringatan bila mengedit.
  const log = ss.getSheetByName('_LOG');
  if (log && !ss.getProtections(SpreadsheetApp.ProtectionType.RANGE).some(function (p) { return p.getDescription() === DESK_LOG; })) {
    log.getRange('A:H').protect().setDescription(DESK_LOG).setWarningOnly(true);
  }
  return n;
}

function sheetProfil_(ss) {
  const sh = ss.getSheetByName('PROFIL');
  if (!sh) throw new Error('Tab PROFIL tidak ditemukan di spreadsheet klien.');
  return sh;
}

/**
 * Tambahkan baris 27..40 bila belum ada, atau perbaiki rumusnya bila rusak. true = ada perubahan.
 * Rumus wajib lewat setFormulas: setValues membaca rumus memakai locale sheet (Indonesia: pemisah ";"),
 * sehingga "=DATE(B12-1,12,31)" menjadi #ERROR!. Menolak menimpa isi yang tidak dikenal.
 */
function pastikanProfil_(sh) {
  const RUMUS = PROFIL_TAMBAHAN.slice(4).map(function (r) { return [r[1]]; }); // baris 31..40, semuanya rumus
  if (String(sh.getRange('A27').getValue()).trim() === PROFIL_TAMBAHAN[0][0]) {
    const rg = sh.getRange('B31:B40'), ada = rg.getFormulas(), tampil = rg.getDisplayValues();
    const rusak = RUMUS.some(function (r, i) { return ada[i][0] !== r[0] || /^#/.test(tampil[i][0]); });
    if (rusak) rg.setFormulas(RUMUS);
    return rusak;
  }
  const kosong = sh.getRange('A27:C40').getValues().every(function (r) { return r.join('') === ''; });
  if (String(sh.getRange('A26').getValue()).trim() !== 'Status_Draft_Label' || !kosong) {
    throw new Error('Struktur tab PROFIL di "' + sh.getParent().getName() + '" tidak dikenali (baris 27-40 sudah berisi). Periksa manual.');
  }
  sh.getRange('A27:A40').setValues(PROFIL_TAMBAHAN.map(function (r) { return [r[0]]; })).setFontWeight('bold');
  sh.getRange('C27:C40').setValues(PROFIL_TAMBAHAN.map(function (r) { return [r[2]]; })).setFontStyle('italic').setFontColor('#4B5563');
  sh.getRange('B31:B40').setFormulas(RUMUS);
  sh.getRange('A27:C40').setBorder(true, true, true, true, true, true, '#D1D5DB', null);
  sh.getRange('B27:B30').setNumberFormat('@').setBackground('#EFF6FF');
  ['B33', 'B34', 'B39', 'B40'].forEach(function (a) { sh.getRange(a).setNumberFormat('dd/mm/yy'); });
  return true;
}

/** Tulis isian form ke PROFIL. Teks diberi awalan ' (teksAman_) agar tidak terbaca sebagai rumus. */
function tulisProfil_(ss, idKlien, data) {
  const sh = sheetProfil_(ss);
  pastikanProfil_(sh);
  sh.getRange('B4').setNumberFormat('@'); // NPWP disimpan sebagai teks agar angka 0 di depan tidak hilang.
  const p = data.profil;
  sh.getRange('B2:B18').setValues([[idKlien], [teksAman_(data.nama)], [data.npwp], [teksAman_(p.nppkp)], [teksAman_(p.alamat)],
    [teksAman_(p.kota)], [teksAman_(p.telepon)], [teksAman_(p.klu)], [data.jenis],
    [p.tglPengukuhan ? Utilities.parseDate(p.tglPengukuhan, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : ''],
    [data.tahun], [teksAman_(p.penandatangan)], [teksAman_(p.jabatan)], [teksAman_(p.kotaTglTtd)],
    [p.periode], [p.format], [p.tarif]]);
  sh.getRange('B11').setNumberFormat('dd/mm/yyyy');
  sh.getRange('B27:B30').setValues([[teksAman_(p.kodePos)], [teksAman_(p.bidangUsaha)], [teksAman_(p.namaKuasa)], [teksAman_(p.jabatanKuasa)]]);
}

/** Murni: nilai kolom B PROFIL baris 1..40 (indeks = baris-1, tanggal sudah 'yyyy-MM-dd') -> data form. */
function profilKeForm_(v) {
  const f = {};
  Object.keys(PROFIL_BARIS).forEach(function (k) { const x = v[PROFIL_BARIS[k] - 1]; f[k] = x == null ? '' : String(x).trim(); });
  f.jenisUsaha = f.jenisUsaha.toUpperCase();
  f.periode = f.periode || 'Tahunan';
  f.format = f.format || 'Dua Kolom';
  const tarif = Number(v[PROFIL_BARIS.tarif - 1]);
  f.tarif = f.tarif === '' || !isFinite(tarif) ? '11' : String(Math.round(tarif * 10000) / 100);
  return f;
}

/** Validasi murni (tanpa layanan Google) supaya bisa diuji di Node. Melempar Error berbahasa Indonesia.
 *  idKecuali = ID klien yang sedang diedit (tidak dihitung sebagai duplikat dirinya sendiri). */
function validasiKlien_(form, barisKlien, idKecuali) {
  form = form || {};
  const nama = String(form.nama || '').trim().replace(/\s+/g, ' ');
  if (!nama) throw new Error('Nama klien wajib diisi.');
  if (/[\/\\]/.test(nama)) throw new Error('Nama klien tidak boleh mengandung tanda / atau \\.');

  const npwpMentah = String(form.npwp || '').trim();
  if (!npwpMentah) throw new Error('NPWP wajib diisi.');
  const npwp = npwpMentah.replace(/[.\-\s]/g, ''); // izinkan format 01.234.567.8-901.000
  if (!/^\d+$/.test(npwp)) throw new Error('NPWP hanya boleh berisi angka (titik dan strip boleh sebagai pemisah).');
  if (npwp.length !== 15 && npwp.length !== 16) {
    throw new Error('NPWP harus 15 atau 16 digit angka. Yang diisi: ' + npwp.length + ' digit.');
  }

  const jenis = String(form.jenisUsaha || '').trim().toUpperCase();
  if (JENIS_USAHA_VALID.indexOf(jenis) === -1) {
    throw new Error('Jenis usaha wajib dipilih: Dagang, Jasa, atau Manufaktur.');
  }

  const tahun = Number(form.tahun);
  if (!/^\d{4}$/.test(String(form.tahun || '').trim()) || tahun < 2000 || tahun > 2100) {
    throw new Error('Tahun buku harus 4 digit angka, misalnya 2026.');
  }

  // Duplikat = NPWP + tahun buku yang sama sudah terdaftar di sheet KLIEN (kolom C = NPWP, E = Tahun).
  const dobel = (barisKlien || []).slice(1).some(function (r) {
    return String(r[0]) !== String(idKecuali || '') && String(r[2]).replace(/\D/g, '') === npwp && Number(r[4]) === tahun;
  });
  if (dobel) throw new Error('Klien dengan NPWP ' + npwp + ' untuk tahun buku ' + tahun + ' sudah terdaftar.');

  return { nama: nama, npwp: npwp, jenis: jenis, tahun: tahun, profil: validasiProfil_(form) };
}

/** Isian PROFIL selain identitas utama. Semua opsional kecuali yang punya nilai bawaan. */
function validasiProfil_(form) {
  const teks = function (k, label, maks) {
    const v = String(form[k] || '').trim().replace(/\s+/g, ' ');
    if (v.length > maks) throw new Error(label + ' maksimal ' + maks + ' karakter.');
    return v;
  };
  const p = {
    nppkp: teks('nppkp', 'NPPKP', 50), alamat: teks('alamat', 'Alamat', 300), kota: teks('kota', 'Kota', 60),
    telepon: teks('telepon', 'No. telepon', 30), klu: teks('klu', 'KLU', 5), penandatangan: teks('penandatangan', 'Penandatangan', 100),
    jabatan: teks('jabatan', 'Jabatan penandatangan', 60).toUpperCase() || 'DIREKTUR', kotaTglTtd: teks('kotaTglTtd', 'Kota & tanggal TTD', 100),
    kodePos: teks('kodePos', 'Kode pos', 5), bidangUsaha: teks('bidangUsaha', 'Usaha', 150), namaKuasa: teks('namaKuasa', 'Nama kuasa', 100),
    jabatanKuasa: teks('jabatanKuasa', 'Jabatan kuasa', 60).toUpperCase()
  };
  if (p.kodePos && !/^\d{5}$/.test(p.kodePos)) throw new Error('Kode pos harus 5 digit angka.');
  if (p.telepon && !/^[0-9+()\-\s]+$/.test(p.telepon)) throw new Error('No. telepon hanya boleh berisi angka, spasi, +, -, atau tanda kurung.');
  if (p.klu && !/^\d{5}$/.test(p.klu)) throw new Error('KLU harus 5 digit angka, misalnya 47111.');

  p.tglPengukuhan = String(form.tglPengukuhan || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.tglPengukuhan);
  if (p.tglPengukuhan && (!m || new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDate() !== +m[3])) {
    throw new Error('Tanggal pengukuhan tidak valid.');
  }

  const periode = String(form.periode || 'Tahunan').trim();
  if (periode === 'Tahunan') p.periode = 'Tahunan';
  else if (/^(?:[1-9]|1[0-2])$/.test(periode)) p.periode = Number(periode); // rumus template: ISNUMBER(B16) = laporan bulanan
  else throw new Error('Periode laporan harus "Tahunan" atau bulan 1-12.');

  p.format = String(form.format || 'Dua Kolom').trim();
  if (FORMAT_LAPORAN_VALID.indexOf(p.format) === -1) throw new Error('Format laporan harus "Dua Kolom" atau "Bulan Ini".');

  const tarif = String(form.tarif == null || form.tarif === '' ? '11' : form.tarif).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(tarif) || Number(tarif) > 100) throw new Error('Tarif PPh Badan harus persen 0-100, misalnya 11 atau 22.');
  p.tarif = Math.round(Number(tarif) * 100) / 10000; // 11 (%) -> 0.11, sesuai PROFIL!B18
  return p;
}

/**
 * Salin akun MASTER_COA yang relevan (Jenis_Usaha_Relevan berisi jenis ini atau "SEMUA", Status Aktif/kosong)
 * ke tab COA klien. Kode yang sudah ada di template: nama & status diperbarui, struktur (kategori,
 * sub-kelompok) tetap dari template karena dipakai rumus laporan. Kode baru ditambahkan di bawah.
 * MASTER_COA kosong = COA bawaan template dipakai apa adanya.
 */
function isiCoaDariMaster_(ss, masterAdmin, jenis) {
  const master = masterAdmin.getSheetByName('MASTER_COA').getDataRange().getValues().slice(1);
  const relevan = master.filter(function (r) {
    const untuk = String(r[4]).toUpperCase().split(/[,;\/\s]+/);
    const status = String(r[5]).trim().toLowerCase();
    return String(r[0]).trim() && (untuk.indexOf(jenis) !== -1 || untuk.indexOf('SEMUA') !== -1)
      && (status === '' || status === 'aktif');
  });
  if (!relevan.length) return 0;

  const coa = ss.getSheetByName('COA');
  if (!coa) throw new Error('Tab COA tidak ditemukan pada template.');
  const isi = coa.getDataRange().getValues();
  const barisKode = {};
  isi.forEach(function (r, i) { if (i > 0 && String(r[0]).trim()) barisKode[String(r[0]).trim()] = i + 1; });

  const baru = [];
  relevan.forEach(function (r) {
    const kode = String(r[0]).trim();
    if (barisKode[kode]) {
      coa.getRange(barisKode[kode], 2).setValue(r[1]);
      coa.getRange(barisKode[kode], 8).setValue('Aktif');
    } else {
      // Kolom COA: Kode, Nama, Kategori, Sub_Kelompok, Saldo_Normal, Saldo_Awal, Saldo_Tahun_Lalu, Status, Keterangan
      baru.push(["'" + kode, r[1], r[2], '', r[3], 0, 0, 'Aktif', 'Dari MASTER_COA']);
    }
  });
  if (baru.length) {
    const terakhir = isi.reduce(function (n, r, i) { return String(r[0]).trim() ? i + 1 : n; }, 1);
    if (terakhir + baru.length > 200) throw new Error('Tab COA penuh: maksimal 199 akun (batas rumus template).');
    coa.getRange(terakhir + 1, 1, baru.length, 9).setValues(baru);
  }
  return relevan.length;
}

if (typeof module !== 'undefined') module.exports = { validasiKlien_: validasiKlien_, profilKeForm_: profilKeForm_, PROFIL_TAMBAHAN: PROFIL_TAMBAHAN };
