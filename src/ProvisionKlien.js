/**
 * Tahap 1.4 - Buat klien baru otomatis (dipanggil dari form "Klien" di WebApp).
 * Syarat: setupAwal() sudah dijalankan, dan 3 template sudah ada sebagai Google Sheets
 * di folder 01_TEMPLATE dengan nama persis: "Modul_Dagang", "Modul_Jasa", "Modul_Manufaktur".
 */
var JENIS_USAHA_VALID = ['DAGANG', 'JASA', 'MANUFAKTUR'];
var FORMAT_LAPORAN_VALID = ['Dua Kolom', 'Bulan Ini'];

function buatKlienBaru(form) {
  // 1) Izin pemilik & validasi form.
  const email = wajibPemilik();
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
    const profil = ss.getSheetByName('PROFIL');
    if (!profil) throw new Error('Tab PROFIL tidak ditemukan pada template "' + namaTemplate + '".');
    profil.getRange('B4').setNumberFormat('@'); // NPWP disimpan sebagai teks agar angka 0 di depan tidak hilang.
    const p = data.profil;
    // PROFIL B2..B18 (urutan baris template). Teks diberi awalan ' (teksAman_) agar tidak terbaca sebagai rumus.
    profil.getRange('B2:B18').setValues([[idKlien], [teksAman_(data.nama)], [data.npwp], [teksAman_(p.nppkp)], [teksAman_(p.alamat)],
      [teksAman_(p.kota)], [teksAman_(p.telepon)], [teksAman_(p.klu)], [data.jenis],
      [p.tglPengukuhan ? Utilities.parseDate(p.tglPengukuhan, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : ''],
      [data.tahun], [teksAman_(p.penandatangan)], [teksAman_(p.jabatan)], [teksAman_(p.kotaTglTtd)],
      [p.periode], [p.format], [p.tarif]]);
    const jumlahCoa = isiCoaDariMaster_(ss, masterAdmin, data.jenis);

    // 6) Catat di KLIEN dan _LOG.
    klienSheet.appendRow([idKlien, data.nama, "'" + data.npwp, data.jenis, data.tahun,
      salinan.getId(), folderTahun.getId(), 'Aktif', email, new Date()]);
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

/** Validasi murni (tanpa layanan Google) supaya bisa diuji di Node. Melempar Error berbahasa Indonesia. */
function validasiKlien_(form, barisKlien) {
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
    return String(r[2]).replace(/\D/g, '') === npwp && Number(r[4]) === tahun;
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
    jabatan: teks('jabatan', 'Jabatan penandatangan', 60).toUpperCase() || 'DIREKTUR', kotaTglTtd: teks('kotaTglTtd', 'Kota & tanggal TTD', 100)
  };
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

if (typeof module !== 'undefined') module.exports = { validasiKlien_: validasiKlien_ };
