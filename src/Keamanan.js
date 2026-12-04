/**
 * Tahap 1.3 - Pengaman akses: hanya pemilik (OWNER_EMAIL di sheet CONFIG MASTER_ADMIN) yang boleh lanjut.
 * Panggil wajibPemilik() di baris pertama setiap fungsi backend publik.
 */
function wajibPemilik() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  // Email kosong = Google tidak memberi tahu siapa penggunanya -> tolak (fail-closed).
  if (!email) throw new Error('Akses ditolak: identitas pengguna tidak diketahui.');

  const masterAdminId = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!masterAdminId) {
    // Sebelum setupAwal(): CONFIG belum ada, jadi hanya akun pemilik skrip (effective user) yang lolos.
    if (email !== String(Session.getEffectiveUser().getEmail()).trim().toLowerCase()) {
      throw new Error('Akses ditolak.');
    }
    return email;
  }

  const rows = SpreadsheetApp.openById(masterAdminId).getSheetByName('CONFIG').getDataRange().getValues();
  const baris = rows.filter(function (r) { return String(r[0]).trim() === 'OWNER_EMAIL'; })[0];
  const owner = baris ? String(baris[1]).trim().toLowerCase() : '';
  if (!owner) throw new Error('OWNER_EMAIL belum diisi di sheet CONFIG MASTER_ADMIN.');
  if (email !== owner) throw new Error('Akses ditolak.');
  return email;
}
