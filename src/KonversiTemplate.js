/**
 * Jalankan sekali dari editor: ubah setiap *.xlsx di 01_TEMPLATE menjadi Google Sheet bernama sama
 * (tanpa .xlsx), rumus tetap hidup. File xlsx asli tidak diubah; Sheet yang sudah ada dilewati.
 */
function konversiTemplate() {
  wajibPemilik();
  const folderId = PropertiesService.getScriptProperties().getProperty('FOLDER_ID_01_TEMPLATE');
  if (!folderId) throw new Error('FOLDER_ID_01_TEMPLATE belum ada. Jalankan setupAwal() terlebih dahulu.');
  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFilesByType(MimeType.MICROSOFT_EXCEL);
  while (files.hasNext()) {
    const f = files.next();
    const nama = f.getName().replace(/\.xlsx$/i, '');
    if (adaSheetBernama_(folder, nama)) { Logger.log('Lewati (sudah ada): ' + nama); continue; }
    const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/copy?fields=id,name', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify({ name: nama, mimeType: MimeType.GOOGLE_SHEETS, parents: [folderId] })
    });
    if (res.getResponseCode() !== 200) throw new Error('Gagal konversi ' + nama + ': ' + res.getContentText());
    Logger.log('OK: ' + nama + ' -> ' + JSON.parse(res.getContentText()).id);
  }
}

/** Jalankan setelah konversiTemplate(): hitung rumus & sel error (#REF!, #NAME?, #ERROR!, dst.) di tiap Sheet template. */
function cekTemplateSheets() {
  wajibPemilik();
  const folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID_01_TEMPLATE'));
  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (files.hasNext()) {
    const f = files.next();
    let rumus = 0; const error = [];
    SpreadsheetApp.openById(f.getId()).getSheets().forEach(function (sh) {
      const rg = sh.getDataRange(), fm = rg.getFormulas(), dv = rg.getDisplayValues();
      for (let r = 0; r < fm.length; r++) for (let c = 0; c < fm[r].length; c++) {
        if (!fm[r][c]) continue;
        rumus++;
        if (/^#(REF!|NAME\?|ERROR!|VALUE!|DIV\/0!|N\/A|NUM!)/.test(dv[r][c]) && error.length < 10)
          error.push(sh.getName() + '!' + rg.getCell(r + 1, c + 1).getA1Notation() + ' ' + dv[r][c]);
      }
    });
    Logger.log(f.getName() + ': ' + rumus + ' rumus, ' + (error.length ? 'ERROR: ' + error.join('; ') : 'tanpa error'));
  }
}

function adaSheetBernama_(folder, nama) {
  const it = folder.getFilesByName(nama);
  while (it.hasNext()) if (it.next().getMimeType() === MimeType.GOOGLE_SHEETS) return true;
  return false;
}
