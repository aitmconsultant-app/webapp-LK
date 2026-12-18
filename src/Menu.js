/**
 * Susunan menu sidebar per peran. Dikirim ke halaman saat masuk (sesiBaru_/sesiSaya); Index.html hanya menggambar.
 * Item: { id, label, ikon, panel: [id panel], tab?: [label tab] }. Grup: { grup, ikon, isi: [item] }.
 * Panel = fungsi initX lama (lihat panelInit di Index.html). Hak akses tetap dicek di server tiap fungsi.
 */
/** editCoa: Staff yang diberi izin edit Master COA oleh Super Admin (kolom USERS Edit_Master_COA). */
function menuUntuk_(role, editCoa) {
  const sa = role === 'Super Admin';
  return [
    { id: 'beranda', label: 'Dashboard', ikon: 'dashboard', panel: ['beranda'] },
    { id: 'klien', label: 'Klien', ikon: 'klien', panel: ['klien'] },
    { grup: 'Input', ikon: 'input', isi: [
      { id: 'input', label: 'Input Transaksi', ikon: 'input', panel: ['input-transaksi', 'upload-dokumen', 'import-excel'], tab: ['Input manual', 'Upload Dokumen', 'Import Excel'] },
      { id: 'data-dasar', label: 'Data Dasar', ikon: 'input', panel: ['data-dasar'] }] },
    { id: 'laporan', label: 'Laporan', ikon: 'laporan', panel: ['proses', 'laporan'] },
    { grup: 'Penyesuaian', ikon: 'penyesuaian', isi: [
      { id: 'tax-plan', label: 'Penyesuaian Tax Plan', ikon: 'penyesuaian', panel: ['tax-plan'], tip: 'Data dasar diedit menyesuaikan tax plan' },
      { id: 'koreksi-fiskal', label: 'Koreksi Fiskal', ikon: 'penyesuaian', panel: ['koreksi-fiskal'],
        tip: 'Koreksi = jurnal baru di JM bertanda "Koreksi Fiskal". Data mentah tidak diubah.' }] },
    { grup: 'Pengaturan', ikon: 'pengaturan', isi: [
      { id: 'coa', label: sa || editCoa ? 'Master COA' : 'Daftar COA', ikon: 'pengaturan', panel: ['coa'] },
      { id: 'master-barang', label: 'Master Barang', ikon: 'pengaturan', panel: ['master-barang'] }]
      .concat(sa ? [{ id: 'kelola-user', label: 'Kelola User', ikon: 'pengaturan', panel: ['kelola-user'] }] : []) }
  ];
}

if (typeof module !== 'undefined') module.exports = { menuUntuk_: menuUntuk_ };
