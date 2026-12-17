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
  const perubahan = [], periode = [];
  for (let m = 1; m <= 12; m++) {
    const pr = statusSatu_(cfg, 'PROSES', m, function () { return hasilProses_(d, m); });
    const pj = statusSatu_(cfg, 'PENYESUAIAN', m, function () { return hasilPenyesuaian_(d, m); });
    if (pr.status !== 'Belum diproses') terakhir = m;
    periode.push(statusPeriode_(cfg, m));
    if (pr.status === 'Ada perubahan setelah diproses' || pj.status === 'Ada perubahan setelah diproses') perubahan.push(NAMA_BULAN[m - 1]);
  }
  return {
    bukti: input.bukti,
    inputTerakhir: input.terakhir ? Utilities.formatDate(input.terakhir, tz, 'dd/MM/yyyy') : '',
    bulanInput: ym[0] === d.tahun ? ym[1] : 0,
    bulanProses: terakhir,
    perubahan: perubahan,
    tahun: d.tahun,
    progres: progresPeriode_(periode),
    bulanLewat: bulanLewat_(d.tahun, new Date())
  };
}

/** Data dashboard di luar per-klien: PIC tiap klien dan jumlah user. Staff hanya melihat dirinya sendiri sebagai PIC. */
function ringkasanDashboard(sesi) {
  const u = wajibAktif_(sesi);
  if (u.role !== 'Super Admin') {
    const pic = {}; (u.klien || []).forEach(function (id) { pic[id] = u.nama; });
    return { superAdmin: false, pic: pic };
  }
  const ma = masterAdmin_(), pemilik = emailPemilik_(ma);
  const users = usersSheet_(ma).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]).trim(); })
    .map(function (r) { return cariUser_([[], r], String(r[0])); })
    .filter(function (x) { return x.email !== pemilik; });
  const aktif = users.filter(function (x) { return x.status === 'Aktif'; });
  return {
    superAdmin: true,
    pic: picPerKlien_(users),
    userAktif: aktif.length + 1, // + pemilik
    staf: aktif.filter(function (x) { return x.role === 'Staff'; }).length,
    namaPic: aktif.filter(function (x) { return (x.klien || []).length; }).map(function (x) { return x.nama; })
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

/** Jumlah bulan Final/Locked, dan bulan terakhir yang Final/Locked berurutan dari Januari. */
function progresPeriode_(status) {
  let final = 0, terakhir = 0, putus = false;
  status.forEach(function (s, i) {
    const ok = s === 'Final' || s === 'Locked';
    if (ok) final++;
    if (ok && !putus) terakhir = i + 1; else putus = true;
  });
  return { final: final, terakhir: terakhir };
}

/** Bulan tahun buku yang sudah lewat per tanggal sekarang (bulan berjalan belum dihitung). */
function bulanLewat_(tahun, sekarang) {
  const t = Number(tahun), y = sekarang.getFullYear();
  return t < y ? 12 : t > y ? 0 : sekarang.getMonth();
}

/** { idKlien: nama PIC } dari daftar user (Klien_Diizinkan). */
function picPerKlien_(users) {
  const hasil = {};
  users.forEach(function (x) { (x.klien || []).forEach(function (id) { hasil[id] = x.nama; }); });
  return hasil;
}

if (typeof module !== 'undefined') module.exports = { ringkasInput_: ringkasInput_, progresPeriode_: progresPeriode_, bulanLewat_: bulanLewat_, picPerKlien_: picPerKlien_ };
