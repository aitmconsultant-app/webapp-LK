/**
 * Tahap 1.3/2.1 - Kerangka WebApp. Deploy: Jalankan sebagai "Pengguna yang mengakses", akses "Siapa saja yang memiliki Akun Google".
 * Yang belum Aktif di USERS hanya melihat halaman Daftar.
 */
function doGet() {
  let u;
  try { u = penggunaSaatIni_(); } catch (e) {
    console.error(e);
    const t = HtmlService.createTemplate('<h3>Akses ditolak</h3><p><?= pesan ?></p>');
    // Diagnosa: email kosong + effective user dikenal = deployment masih berjalan sebagai pemilik ("Jalankan sebagai: Saya").
    let mode = '';
    try { mode = Session.getEffectiveUser().getEmail() ? ' [mode: sebagai pemilik]' : ' [mode: sebagai pengguna]'; } catch (x) { mode = ' [mode: ?]'; }
    t.pesan = e.message + mode;
    return t.evaluate().setTitle('Akses ditolak');
  }
  const aktif = u && u.status === 'Aktif';
  const t = HtmlService.createTemplateFromFile(aktif ? 'Index' : 'Daftar');
  t.email = Session.getActiveUser().getEmail();
  t.role = aktif ? u.role : '';
  return t.evaluate()
    .setTitle('WebApp LK')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Dipakai di Index.html: <?!= include_('NamaFile') ?> */
function include_(nama) {
  return HtmlService.createHtmlOutputFromFile(nama).getContent();
}
