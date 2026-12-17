/**
 * Tahap 1.8 - Laporan utuh (baca-saja di WebApp).
 * Satu set rumus melayani semua tampilan: script hanya mengisi PROFIL!B16 (periode) & B17 (format),
 * lalu menyembunyikan kolom yang tidak dipakai dan tab CALK untuk laporan bulanan.
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/laporan.test.js.
 */
var TAB_ARUS = ['HPP', 'HPP_PRODUKSI', 'LABA_RUGI', 'BEBAN', 'MUTASI_KAS', 'EKUITAS']; // kolom C bulan ini, D akumulasi
// Urutan Bagan 3: HPP -> LR -> NRC -> BY -> AT -> LMK -> Ekuitas -> CALK.
var URUTAN_LAPORAN = [['HPP', 'HPP'], ['HPP_PRODUKSI', 'HPP Produksi'], ['LABA_RUGI', 'Laba Rugi'], ['NERACA', 'Neraca'],
  ['BEBAN', 'Beban Usaha'], ['ASET_TETAP', 'Aset Tetap'], ['MUTASI_KAS', 'Mutasi Kas'], ['EKUITAS', 'Ekuitas'], ['CALK', 'CALK']];

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function muatLaporan(sesi, idKlien, periode, format) {
  wajibAkses(sesi, idKlien);
  const u = wajibAktif_(sesi);
  const p = validasiPeriode_(periode, format);
  const ss = bukaKlien_(idKlien);
  return denganKunciKlien_(idKlien, function () {
    const profil = ss.getSheetByName('PROFIL');
    profil.getRange('B16:B17').setValues([[p.periode], [p.format]]);
    SpreadsheetApp.flush();
    // Kolom/tab tidak disembunyikan di file asli: tab laporan dilindungi (hanya pemilik), staf tidak boleh mengubahnya.
    const k = kolomTampil_(p);
    const laporan = [];
    URUTAN_LAPORAN.forEach(function (t) {
      const sh = ss.getSheetByName(t[0]);
      if (!sh || (t[0] === 'CALK' ? !k.calk : sh.isSheetHidden())) return;
      const kolom = TAB_ARUS.indexOf(t[0]) !== -1 ? k.arus : t[0] === 'NERACA' ? k.neraca : {};
      laporan.push(Object.assign({ tab: t[0], nama: t[1] }, bacaLaporan_(sh, kolom)));
    });
    const draft = laporanDraft_(bacaConfig_(ss), p.periode);
    if (draft) laporan.forEach(function (l) { l.judul = judulDraft_(l.judul); });
    const cek = ss.getSheetByName('CEK_KESEHATAN');
    const adaInput = Object.keys(LAYOUT).some(function (n) { const sh = ss.getSheetByName(n); return sh && bacaIsi_(sh).length > 0; });
    return { periode: p.periode, format: p.format, laporan: laporan, cek: cek ? bacaCek_(cek) : [], adaInput: adaInput, draft: draft,
      tahun: tahunBuku_(ss), pembanding: pilihanPembanding_(klienRows_(), idKlien, function (id) { return bolehKlien_(u, id); }) };
  });
}

/**
 * Pembanding tahun (hanya tampil di web, tidak ikut Export): Laba Rugi tahunan klien NPWP sama tahun sebelumnya.
 * idLain wajib ada di pilihanPembanding_ untuk user ini. Periode file tahun lain dikembalikan seperti semula setelah dibaca.
 */
function muatPembanding(sesi, idKlien, idLain) {
  wajibAkses(sesi, idKlien);
  const u = wajibAktif_(sesi);
  const pilih = pilihanPembanding_(klienRows_(), idKlien, function (id) { return bolehKlien_(u, id); })
    .filter(function (x) { return x.id === String(idLain); })[0];
  if (!pilih) throw new Error('Tahun pembanding tidak tersedia untuk klien ini.');
  const ss = bukaKlien_(pilih.id);
  return { id: pilih.id, tahun: pilih.tahun, nilai: bacaTahunan_(pilih.id, ss, function () {
    const sh = ss.getSheetByName('LABA_RUGI');
    return sh ? ringkasLR_(sh.getDataRange().getValues()) : {};
  }) };
}

/** Baca angka tahunan: isi PROFIL!B16:B17 = Tahunan/Dua Kolom, baca(), lalu kembalikan isi semula. Dipakai juga TaxPlan.js. */
function bacaTahunan_(idKlien, ss, baca) {
  return denganKunciKlien_(idKlien, function () {
    const rg = ss.getSheetByName('PROFIL').getRange('B16:B17'), lama = rg.getValues();
    rg.setValues([['Tahunan'], ['Dua Kolom']]);
    SpreadsheetApp.flush();
    try {
      return baca();
    } finally {
      rg.setValues(lama);
      SpreadsheetApp.flush();
    }
  });
}

/**
 * Kunci satu klien selama fn berjalan (mengisi PROFIL!B16:B17 lalu membaca rumusnya). Kunci global hanya dipegang
 * sebentar untuk cek-dan-pasang tanda di cache, jadi orang yang membuka laporan klien lain tidak ikut menunggu.
 * shortcut: tanda kedaluwarsa 120 detik; bila satu pembacaan laporan lebih lama dari itu, pembaca kedua bisa ikut masuk.
 */
function denganKunciKlien_(idKlien, fn) {
  const cache = CacheService.getScriptCache(), kunci = 'lapKlien:' + idKlien, token = Utilities.getUuid();
  const batas = Date.now() + 30000;
  for (;;) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(Math.max(1000, batas - Date.now()))) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
    let dapat = false;
    try {
      if (!cache.get(kunci)) { cache.put(kunci, token, 120); dapat = true; }
    } finally {
      lock.releaseLock();
    }
    if (dapat) break;
    if (Date.now() >= batas) throw new Error('Laporan klien ini sedang dibuka orang lain. Tunggu sebentar lalu coba lagi.');
    Utilities.sleep(500);
  }
  try {
    return fn();
  } finally {
    if (cache.get(kunci) === token) cache.remove(kunci); // jangan hapus tanda milik pembaca lain (bila tanda kita sudah kedaluwarsa)
  }
}

/**
 * Tahap 1.9 - Export laporan. Semua perubahan dilakukan pada salinan sementara (file asli tidak disentuh):
 * isi PROFIL!B16:B17, atur kolom, buang tab sistem (+ CALK untuk bulanan), export, simpan di folder klien, salinan ke Trash.
 * xlsx: semua tab dengan rumus hidup. pdf: hanya tab laporan (tab lain disembunyikan; kolom tersembunyi tidak tercetak).
 * Periode belum Final/Locked: judul tiap laporan diawali [DRAFT], nama file berakhiran _DRAFT, dan PDF mencetak
 * nama salinan ("[DRAFT] ...") di kepala setiap halaman, supaya tidak terkirim ke klien sebagai angka final.
 */
var TAB_SISTEM = ['_LOG', '_CONFIG'];
var PDF_OPSI = '&size=A4&portrait=true&fitw=true&gridlines=false&sheetnames=false&pagenum=CENTER';

function exportLaporan(sesi, idKlien, periode, format, jenisFile) {
  const email = wajibAkses(sesi, idKlien);
  const p = validasiPeriode_(periode, format);
  if (jenisFile !== 'xlsx' && jenisFile !== 'pdf') throw new Error('Jenis file harus Excel atau PDF.');
  const r = klienRow_(idKlien);
  const ss = bukaKlien_(idKlien);
  const folder = DriveApp.getFolderById(String(r[6]));
  const draft = laporanDraft_(bacaConfig_(ss), p.periode);
  const nama = namaFileExport_(r[1], tahunBuku_(ss), p, jenisFile, draft);
  const temp = DriveApp.getFileById(ss.getId()).makeCopy((draft ? TANDA_DRAFT : '_TEMP_') + nama, folder);
  try {
    const salinan = SpreadsheetApp.openById(temp.getId());
    salinan.getSheetByName('PROFIL').getRange('B16:B17').setValues([[p.periode], [p.format]]);
    aturTampilan_(salinan, p);
    SpreadsheetApp.flush();
    // Baris 2 = nama laporan (baris 1-3 judul); ASET_TETAP tidak punya baris judul, cukup kepala halaman PDF.
    if (draft) URUTAN_LAPORAN.forEach(function (t) {
      const sh = t[0] !== 'ASET_TETAP' && salinan.getSheetByName(t[0]);
      if (sh) { const c = sh.getRange('A2'); c.setValue(TANDA_DRAFT + c.getDisplayValue()); }
    });
    const buang = TAB_SISTEM.concat(p.periode === 'Tahunan' ? [] : ['CALK'])
      .map(function (n) { return salinan.getSheetByName(n); }).filter(Boolean);
    bekukanRujukan_(salinan, buang.map(function (sh) { return sh.getName(); }));
    buang.forEach(function (sh) { salinan.deleteSheet(sh); });
    if (jenisFile === 'pdf') {
      const lap = URUTAN_LAPORAN.map(function (t) { return t[0]; });
      salinan.getSheets().forEach(function (sh) { if (lap.indexOf(sh.getName()) === -1) sh.hideSheet(); });
    }
    SpreadsheetApp.flush();
    // Export ulang periode/format yang sama menggantikan file lama, versi DRAFT maupun final.
    const hasil = kirimEkspor_(temp.getId(), 'format=' + jenisFile + (jenisFile === 'pdf' ? PDF_OPSI + '&printtitle=' + draft : ''), folder, nama,
      [true, false].map(function (x) { return namaFileExport_(r[1], tahunBuku_(ss), p, jenisFile, x); }));
    catatLog_(ss, email, 'export ' + jenisFile, '', '', '', nama, '');
    return hasil;
  } finally {
    temp.setTrashed(true);
  }
}

/**
 * Ekspor spreadsheet sementara (query = 'format=xlsx...'), buang file lama bernama namaLama di folder (ke Trash, bisa dipulihkan),
 * simpan hasilnya di folder, lalu kembalikan isinya. Isi file, bukan link Drive: file milik pemilik, akun Google staf ditolak (403).
 */
function kirimEkspor_(idTemp, query, folder, nama, namaLama) {
  const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + idTemp + '/export?' + query,
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Export gagal (kode ' + res.getResponseCode() + '). Coba lagi sebentar lagi.');
  namaLama.forEach(function (n) { const it = folder.getFilesByName(n); while (it.hasNext()) it.next().setTrashed(true); });
  const file = folder.createFile(res.getBlob().setName(nama));
  return { nama: nama, isi: Utilities.base64Encode(file.getBlob().getBytes()), mime: file.getMimeType() };
}

/** Rumus di tab lain yang merujuk tab yang akan dibuang diganti nilainya, agar tidak menjadi #REF! di .xlsx. */
function bekukanRujukan_(ss, namaTab) {
  namaTab.forEach(function (n) {
    ss.createTextFinder("'?" + n + "'?!").useRegularExpression(true).matchFormulaText(true).findAll()
      .filter(function (rg) { return namaTab.indexOf(rg.getSheet().getName()) === -1; })
      .forEach(function (rg) { rg.copyTo(rg, { contentsOnly: true }); });
  });
}

// ---------------------------------------------------------------- akses spreadsheet

function aturTampilan_(ss, p) {
  const k = kolomTampil_(p);
  TAB_ARUS.forEach(function (n) { const sh = ss.getSheetByName(n); if (sh) tampilkan_(sh, k.arus); });
  const nrc = ss.getSheetByName('NERACA');
  if (nrc) tampilkan_(nrc, k.neraca);
  const calk = ss.getSheetByName('CALK');
  if (calk) { if (k.calk) calk.showSheet(); else calk.hideSheet(); }
}

function tampilkan_(sh, kolom) {
  Object.keys(kolom).forEach(function (c) {
    if (kolom[c]) sh.showColumns(+c); else sh.hideColumns(+c);
  });
}

/** Baris 1-3 judul, baris 5 header, baris 6+ isi; ASET_TETAP: header baris 1. kolom = {no: tampil?} menimpa status sembunyi. */
function bacaLaporan_(sh, kolom) {
  const nilai = sh.getDataRange().getDisplayValues();
  const lebar = nilai[0].length;
  const tampil = [];
  for (let c = 1; c <= lebar; c++) if (c in kolom ? kolom[c] : !sh.isColumnHiddenByUser(c)) tampil.push(c - 1);
  const ambil = function (r) { return tampil.map(function (c) { return r[c]; }); };
  const proses = sh.getName() === 'ASET_TETAP';
  const judul = proses ? ['Daftar Aset Tetap & Penyusutan'] : nilai.slice(0, 3).map(function (r) { return r[0]; }).filter(String);
  const isi = nilai.slice(proses ? 1 : 5).map(ambil).filter(adaIsi_);
  return { judul: judul, header: ambil(nilai[proses ? 0 : 4]), baris: isi };
}

function bacaCek_(sh) {
  return sh.getRange(6, 1, Math.max(1, sh.getLastRow() - 5), 6).getDisplayValues()
    .filter(function (r) { return r[1]; })
    .map(function (r) { return { no: r[0], cek: r[1], a: r[2], b: r[3], selisih: r[4], ok: /HIJAU/.test(r[5]) }; });
}

// ---------------------------------------------------------------- logika murni

function validasiPeriode_(periode, format) {
  const s = String(periode == null ? '' : periode).trim();
  const p = s === 'Tahunan' ? 'Tahunan' : Number(s);
  if (p !== 'Tahunan' && !(p >= 1 && p <= 12 && p === Math.floor(p))) throw new Error('Periode harus Tahunan atau bulan 1-12.');
  const f = String(format || '').trim();
  if (f !== 'Bulan Ini' && f !== 'Dua Kolom') throw new Error('Format harus "Bulan Ini" atau "Dua Kolom".');
  return { periode: p, format: f };
}

/**
 * Kolom yang tampil (nomor kolom -> true/false).
 * Tahunan: kolom "bulan ini" sama dengan akumulasi -> sembunyikan C; neraca tanpa kolom akhir bulan lalu (E); CALK tampil.
 * Bulanan "Bulan Ini": akumulasi (D) disembunyikan. CALK hanya untuk laporan tahunan.
 */
function kolomTampil_(p) {
  const tahunan = p.periode === 'Tahunan';
  return {
    arus: { 3: !tahunan, 4: tahunan || p.format === 'Dua Kolom' },
    neraca: { 5: !tahunan },
    calk: tahunan
  };
}

/** {NamaKlien}_LapKeu_{Tahun}-{Bulan|Tahunan}_{BulanIni|DuaKolom}[_DRAFT].{xlsx|pdf}; karakter selain huruf/angka jadi "-". */
function namaFileExport_(namaKlien, tahun, p, ext, draft) {
  const klien = String(namaKlien).trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'Klien';
  const bulan = p.periode === 'Tahunan' ? 'Tahunan' : ('0' + p.periode).slice(-2);
  return klien + '_LapKeu_' + tahun + '-' + bulan + '_' + p.format.replace(' ', '') + (draft ? '_DRAFT' : '') + '.' + (ext || 'xlsx');
}

/** Tanda DRAFT pada nama laporan (judul[1]; judul satu baris: judul[0]). */
function judulDraft_(judul) {
  const i = judul.length > 1 ? 1 : 0;
  return judul.map(function (t, j) { return j === i ? TANDA_DRAFT + t : t; });
}

/** Klien NPWP sama dengan tahun buku lebih awal yang boleh dibuka user -> [{id, tahun}] urut tahun terdekat. */
function pilihanPembanding_(rows, idIni, boleh) {
  const npwp = function (r) { return String(r[2]).replace(/\D/g, ''); };
  const ini = rows.filter(function (r) { return String(r[0]) === String(idIni); })[0];
  if (!ini || !npwp(ini)) return [];
  const sudah = {};
  return rows.filter(function (r) { return npwp(r) === npwp(ini) && Number(r[4]) < Number(ini[4]) && boleh(String(r[0])); })
    .sort(function (a, b) { return Number(b[4]) - Number(a[4]); })
    .filter(function (r) { const t = Number(r[4]); if (sudah[t]) return false; sudah[t] = true; return true; })
    .map(function (r) { return { id: String(r[0]), tahun: Number(r[4]) }; });
}

/** Isi tab LABA_RUGI (getValues) -> { 'kode|URAIAN': akumulasi kolom D } untuk baris 6 dst. */
function ringkasLR_(isi) {
  const hasil = {};
  isi.slice(5).forEach(function (r) {
    const uraian = String(r[1] || '').trim().toUpperCase();
    if (uraian) hasil[String(r[0] || '').trim() + '|' + uraian] = Number(r[3]) || 0;
  });
  return hasil;
}

function adaIsi_(r) {
  return r.some(function (v) { return String(v).trim() !== ''; });
}

if (typeof module !== 'undefined') {
  module.exports = { pilihanPembanding_: pilihanPembanding_, ringkasLR_: ringkasLR_, denganKunciKlien_: denganKunciKlien_, validasiPeriode_: validasiPeriode_, namaFileExport_: namaFileExport_, kolomTampil_: kolomTampil_, adaIsi_: adaIsi_, judulDraft_: judulDraft_ };
}
