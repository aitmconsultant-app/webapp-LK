/**
 * Tahap 1.3/2.1 - Kerangka WebApp. Deploy: Jalankan sebagai "Saya", akses "Siapa saja yang memiliki Akun Google".
 * Halaman selalu Index; Index sendiri menampilkan form masuk (email + PIN) bila belum ada sesi. Cek izin ada di server.
 */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('WebApp LK')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dipakai di Index.html: <?!= include_('NamaFile') ?> */
function include_(nama) {
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}
