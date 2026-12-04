/**
 * Tahap 1.3 - Kerangka WebApp. Deploy: Deploy > New deployment > Web app.
 */
function doGet() {
  try { wajibPemilik(); } catch (e) {
    return HtmlService.createHtmlOutput('<h3>' + e.message + '</h3>').setTitle('Akses ditolak');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('WebApp LK')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
