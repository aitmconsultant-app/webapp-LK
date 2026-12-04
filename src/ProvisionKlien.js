/**
 * Tahap 1.3 - Provisioning klien baru dari template modul (Dagang/Jasa/Manufaktur).
 * Syarat: setupAwal() sudah pernah dijalankan, dan 3 template sudah diunggah sebagai
 * Google Sheets (bukan .xlsx mentah) ke folder 01_TEMPLATE dengan nama persis:
 * "Modul_Dagang", "Modul_Jasa", "Modul_Manufaktur".
 */
function buatKlienBaru(nama, npwp, jenisUsaha, tahunBuku) {
  wajibPemilik();
  const JENIS_VALID = ['DAGANG', 'JASA', 'MANUFAKTUR'];
  jenisUsaha = String(jenisUsaha).toUpperCase();
  if (JENIS_VALID.indexOf(jenisUsaha) === -1) {
    throw new Error('Jenis_Usaha harus salah satu dari: ' + JENIS_VALID.join(', '));
  }

  const props = PropertiesService.getScriptProperties();
  const masterAdminId = props.getProperty('MASTER_ADMIN_ID');
  const templateFolderId = props.getProperty('FOLDER_ID_01_TEMPLATE');
  const klienFolderId = props.getProperty('FOLDER_ID_02_KLIEN');
  if (!masterAdminId || !templateFolderId || !klienFolderId) {
    throw new Error('Jalankan setupAwal() terlebih dahulu.');
  }

  const namaTemplate = 'Modul_' + jenisUsaha.charAt(0) + jenisUsaha.slice(1).toLowerCase();
  const templateFiles = DriveApp.getFolderById(templateFolderId).getFilesByName(namaTemplate);
  if (!templateFiles.hasNext()) {
    throw new Error('Template "' + namaTemplate + '" tidak ditemukan di folder 01_TEMPLATE. Upload sebagai Google Sheet terlebih dahulu.');
  }
  const templateFile = templateFiles.next();

  const idKlien = 'KLN-' + new Date().getTime();
  const klienSubfolder = getOrCreateFolder_(DriveApp.getFolderById(klienFolderId), nama + ' - ' + tahunBuku);
  const copiedFile = templateFile.makeCopy(nama + ' - ' + jenisUsaha + ' - ' + tahunBuku, klienSubfolder);

  const ss = SpreadsheetApp.openById(copiedFile.getId());
  const profil = ss.getSheetByName('PROFIL');
  if (!profil) throw new Error('Sheet PROFIL tidak ditemukan pada template "' + namaTemplate + '".');
  profil.getRange('B2').setValue(idKlien);
  profil.getRange('B3').setValue(nama);
  profil.getRange('B4').setValue(npwp);
  profil.getRange('B10').setValue(jenisUsaha);
  profil.getRange('B12').setValue(tahunBuku);

  const masterAdmin = SpreadsheetApp.openById(masterAdminId);
  const klienSheet = masterAdmin.getSheetByName('KLIEN');
  klienSheet.appendRow([
    idKlien, nama, npwp, jenisUsaha, tahunBuku, copiedFile.getId(), klienSubfolder.getId(),
    'Aktif', Session.getActiveUser().getEmail(), new Date()
  ]);
  masterAdmin.getSheetByName('_LOG').appendRow([
    new Date(), Session.getActiveUser().getEmail(), 'buatKlienBaru', nama, '', idKlien,
    'Provisioning klien baru dari template ' + namaTemplate
  ]);

  // Self-check: pastikan baris KLIEN benar-benar tersimpan sebelum klaim sukses.
  const lastRow = klienSheet.getLastRow();
  if (klienSheet.getRange(lastRow, 1).getValue() !== idKlien) {
    throw new Error('Gagal mendaftarkan klien baru ke MASTER_ADMIN.');
  }

  Logger.log('Klien baru dibuat: ' + idKlien + ' | ' + copiedFile.getUrl());
  return { idKlien: idKlien, spreadsheetId: copiedFile.getId(), spreadsheetUrl: copiedFile.getUrl(), folderId: klienSubfolder.getId() };
}
