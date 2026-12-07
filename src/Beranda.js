/**
 * Beranda (dashboard). Daftar klien aktif diambil dari daftarKlienAktif(); ringkasan tiap klien dimuat terpisah
 * lewat ringkasanKlien() supaya dashboard tampil bertahap dan satu klien bermasalah tidak menggagalkan yang lain.
 */
function ringkasanKlien(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const tz = ss.getSpreadsheetTimeZone();
  const tabs = {};
  Object.keys(LAYOUT).forEach(function (n) { const sh = ss.getSheetByName(n); if (sh) tabs[n] = bacaIsi_(sh); });
  const input = ringkasInput_(tabs);
  const ym = input.terakhir ? Utilities.formatDate(input.terakhir, tz, 'yyyy-MM').split('-').map(Number) : [0, 0]; // zona sheet, bukan zona script

  const d = bacaDataProses_(ss);
  const cfg = bacaConfig_(ss);
  let terakhir = 0;
  const perubahan = [];
  for (let m = 1; m <= 12; m++) {
    const pr = statusSatu_(cfg, 'PROSES', m, function () { return hasilProses_(d, m); });
    const pj = statusSatu_(cfg, 'PENYESUAIAN', m, function () { return hasilPenyesuaian_(d, m); });
    if (pr.status !== 'Belum diproses') terakhir = m;
    if (pr.status === 'Ada perubahan setelah diproses' || pj.status === 'Ada perubahan setelah diproses') perubahan.push(NAMA_BULAN[m - 1]);
  }
  return {
    bukti: input.bukti,
    inputTerakhir: input.terakhir ? Utilities.formatDate(input.terakhir, tz, 'dd/MM/yyyy') : '',
    bulanInput: ym[0] === d.tahun ? ym[1] : 0,
    bulanProses: terakhir,
    perubahan: perubahan
  };
}

// ---------------------------------------------------------------- logika murni

/** Jumlah bukti aktif (jurnal AUTO tidak dihitung) dan tanggal transaksi terakhir dari semua tab input. */
function ringkasInput_(tabs) {
  const bukti = {};
  let terakhir = null;
  Object.keys(tabs).forEach(function (n) {
    const L = LAYOUT[n];
    tabs[n].forEach(function (r) {
      if (String(r[0]).indexOf('AUTO-') === 0 || String(r[L.status]).trim().toLowerCase() !== 'aktif') return;
      bukti[n + '|' + String(r[L.no]).trim().toUpperCase()] = true;
      if (r[1] instanceof Date && (!terakhir || r[1] > terakhir)) terakhir = r[1];
    });
  });
  return { bukti: Object.keys(bukti).length, terakhir: terakhir };
}

if (typeof module !== 'undefined') module.exports = { ringkasInput_: ringkasInput_ };
