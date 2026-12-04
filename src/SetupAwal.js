/**
 * Tahap 1.1 - Struktur Drive & MASTER_ADMIN.
 * Jalankan SEKALI dari editor Apps Script: pilih fungsi setupAwal, klik Run.
 * ID folder & spreadsheet disimpan di Script Properties (Project Settings > Script Properties).
 */
function setupAwal() {
  wajibPemilik();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('MASTER_ADMIN_ID')) {
    Logger.log('Setup sudah pernah dijalankan sebelumnya (MASTER_ADMIN_ID sudah ada). Dibatalkan agar tidak duplikat.');
    return;
  }

  const rootKN = getOrCreateFolder_(DriveApp.getRootFolder(), 'KN-Akuntansi');
  const subfolderNames = ['00_SISTEM', '01_TEMPLATE', '02_KLIEN', '03_ARSIP', '04_BACKUP'];
  const folders = {};
  subfolderNames.forEach(function (name) {
    folders[name] = getOrCreateFolder_(rootKN, name);
  });

  const ss = SpreadsheetApp.create('MASTER_ADMIN');
  const sheetDefs = {
    KLIEN: ['ID_Klien', 'Nama', 'NPWP', 'Jenis_Usaha', 'Tahun', 'Spreadsheet_ID', 'Folder_ID', 'Status', 'Dibuat_Oleh', 'Dibuat_Tgl'],
    MASTER_COA: ['Kode', 'Nama_Akun', 'Kategori', 'Saldo_Normal', 'Jenis_Usaha_Relevan', 'Status'],
    CONFIG: ['Kunci', 'Nilai', 'Keterangan'],
    USERS: ['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan'],
    _LOG: ['Waktu', 'Email', 'Aksi', 'Objek', 'Nilai_Lama', 'Nilai_Baru', 'Alasan']
  };
  Object.keys(sheetDefs).forEach(function (name, i) {
    const sheet = i === 0 ? ss.getSheets()[0].setName(name) : ss.insertSheet(name);
    const headers = sheetDefs[name];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });

  ss.getSheetByName('CONFIG').appendRow(['OWNER_EMAIL', Session.getActiveUser().getEmail(), 'Satu-satunya akun yang boleh memakai WebApp']);

  DriveApp.getFileById(ss.getId()).moveTo(folders['00_SISTEM']);

  const toStore = { MASTER_ADMIN_ID: ss.getId(), KN_ROOT_FOLDER_ID: rootKN.getId() };
  subfolderNames.forEach(function (name) {
    toStore['FOLDER_ID_' + name] = folders[name].getId();
  });
  props.setProperties(toStore);

  // Self-check: pastikan semua yang baru dibuat benar-benar ada sebelum klaim sukses.
  subfolderNames.forEach(function (name) {
    if (!DriveApp.getFolderById(toStore['FOLDER_ID_' + name])) throw new Error('Folder ' + name + ' gagal dibuat.');
  });
  if (SpreadsheetApp.openById(toStore.MASTER_ADMIN_ID).getSheets().length !== Object.keys(sheetDefs).length) {
    throw new Error('Jumlah sheet MASTER_ADMIN tidak sesuai.');
  }

  Logger.log('Setup selesai. MASTER_ADMIN_ID=' + toStore.MASTER_ADMIN_ID + ' | KN_ROOT_FOLDER_ID=' + toStore.KN_ROOT_FOLDER_ID);
}

function getOrCreateFolder_(parentFolder, name) {
  const existing = parentFolder.getFoldersByName(name);
  return existing.hasNext() ? existing.next() : parentFolder.createFolder(name);
}
