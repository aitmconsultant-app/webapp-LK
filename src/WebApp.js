/**
 * Tahap 1.3 - Kerangka WebApp. Deploy: Deploy > New deployment > Web app.
 */
function doGet() {
  try { wajibPemilik(); } catch (e) {
    return HtmlService.createHtmlOutput('<h3>' + e.message + '</h3>').setTitle('Akses ditolak');
  }
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('WebApp LK')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dipakai di Index.html: <?!= include_('NamaFile') ?> */
function include_(nama) {
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}
