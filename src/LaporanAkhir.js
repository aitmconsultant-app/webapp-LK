/**
 * Tahap C - Laporan tampilan akhir (Excel + PDF siap cetak/kirim).
 * Angka dibaca dari tab laporan klien (rumus template tetap satu-satunya sumber hitungan), lalu digambar ulang di
 * spreadsheet baru berisi NILAI saja dengan gaya laporan konsultan: kop nama perusahaan, judul, periode, kolom Rp,
 * garis jumlah/total, baris nol disembunyikan, blok tanda tangan dari PROFIL. Template klien tidak diubah, jadi
 * berlaku juga untuk klien lama. Tahunan menambah Rekonsiliasi Fiskal, Angsuran PPh 25 tahun berikutnya, dan CALK.
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/laporanAkhir.test.js.
 */
var AKHIR_FONT = 'Times New Roman';
var AKHIR_RP = '_("Rp"* #,##0_);_("Rp"* (#,##0);_("Rp"* "-"_);_(@_)';
var AKHIR_BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
// [tab, judul, jenis periode ('arus' = PERIODE ..., 'posisi' = PER tanggal), tanda tangan?]
var AKHIR_TAB = [
  ['HPP', 'PERHITUNGAN BEBAN POKOK USAHA', 'arus', false],
  ['HPP_PRODUKSI', 'PERHITUNGAN HARGA POKOK PRODUKSI', 'arus', false],
  ['LABA_RUGI', 'LAPORAN LABA / RUGI', 'arus', true],
  ['NERACA', 'NERACA', 'posisi', true],
  ['BEBAN', '', 'arus', false], // judul = nama tiap kelompok beban (BEBAN OPERASIONAL, BEBAN UMUM & ADMINISTRASI)
  ['ASET_TETAP', 'DAFTAR ASET TETAP', 'posisi', false],
  ['MUTASI_KAS', 'LAPORAN MUTASI KAS & BANK', 'arus', false],
  ['EKUITAS', 'LAPORAN PERUBAHAN EKUITAS', 'arus', false],
  ['REKON_FISKAL', 'REKONSILIASI LABA KOMERSIAL DAN FISKAL', 'arus', true],
  ['CALK', 'CATATAN ATAS LAPORAN KEUANGAN', 'posisi', false]
];
var AKHIR_TAHUNAN = ['REKON_FISKAL', 'CALK']; // hanya laporan tahunan

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

/** Buat file tampilan akhir (xlsx/pdf) di folder klien untuk periode & format yang sedang dilihat. */
function exportLaporanAkhir(sesi, idKlien, periode, format, jenisFile) {
  const email = wajibAkses(sesi, idKlien);
  const p = validasiPeriode_(periode, format);
  if (jenisFile !== 'xlsx' && jenisFile !== 'pdf') throw new Error('Jenis file harus Excel atau PDF.');
  const r = klienRow_(idKlien), ss = bukaKlien_(idKlien), folder = DriveApp.getFolderById(String(r[6]));
  const data = bacaAkhir_(ss, p);
  const halaman = susunAkhir_(data.tab, p, data.profil);
  if (!halaman.length) throw new Error('Belum ada laporan yang bisa dibuat untuk periode ini.');
  const nama = namaFileExport_(r[1], data.profil.tahun, p, jenisFile, data.profil.draft).replace('_LapKeu_', '_LapAkhir_');
  const temp = SpreadsheetApp.create('_TEMP_' + nama);
  const tempFile = DriveApp.getFileById(temp.getId());
  try {
    temp.setSpreadsheetLocale('id_ID');
    const awal = temp.getSheets()[0];
    halaman.forEach(function (h, i) { gambarHalaman_(i ? temp.insertSheet(h.nama) : awal.setName(h.nama), h); });
    SpreadsheetApp.flush();
    const opsi = jenisFile === 'pdf' ? '&size=A4&portrait=true&fitw=true&gridlines=false&sheetnames=false&printtitle=false&pagenum=UNDEFINED' +
      '&top_margin=0.6&bottom_margin=0.6&left_margin=0.6&right_margin=0.6&horizontal_alignment=CENTER' : '';
    const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + temp.getId() + '/export?format=' + jenisFile + opsi,
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Export gagal (kode ' + res.getResponseCode() + '). Coba lagi sebentar lagi.');
    [true, false].forEach(function (x) {
      const lama = folder.getFilesByName(namaFileExport_(r[1], data.profil.tahun, p, jenisFile, x).replace('_LapKeu_', '_LapAkhir_'));
      while (lama.hasNext()) lama.next().setTrashed(true);
    });
    const file = folder.createFile(res.getBlob().setName(nama));
    catatLog_(ss, email, 'export tampilan akhir ' + jenisFile, '', '', '', nama, '');
    return { nama: nama, url: file.getUrl(), unduh: 'https://drive.google.com/uc?export=download&id=' + file.getId() };
  } finally {
    tempFile.setTrashed(true);
  }
}

// ---------------------------------------------------------------- akses spreadsheet

/** Isi PROFIL!B16:B17 (sama dengan muatLaporan), baca nilai + tebal per tab laporan, dan data PROFIL. */
function bacaAkhir_(ss, p) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const profil = ss.getSheetByName('PROFIL');
    profil.getRange('B16:B17').setValues([[p.periode], [p.format]]);
    SpreadsheetApp.flush();
    const tz = ss.getSpreadsheetTimeZone(), pv = profil.getRange('B1:B33').getValues().map(function (x) { return x[0]; });
    const tab = {};
    AKHIR_TAB.forEach(function (t) {
      const sh = ss.getSheetByName(t[0]);
      if (!sh || sh.isSheetHidden()) return;
      const rg = sh.getDataRange();
      tab[t[0]] = {
        v: rg.getValues().map(function (row) { return row.map(function (x) { return x instanceof Date ? Utilities.formatDate(x, tz, 'yyyy-MM') : x; }); }),
        b: rg.getFontWeights().map(function (row) { return row.map(function (w) { return w === 'bold'; }); })
      };
    });
    return {
      tab: tab,
      profil: { nama: String(pv[2] || ''), penandatangan: String(pv[12] || ''), jabatan: String(pv[13] || 'DIREKTUR'),
        kotaTgl: String(pv[14] || ''), tahun: tahunBuku_(ss), tarif: Number(pv[17]) || 0, draft: laporanDraft_(bacaConfig_(ss), p.periode) }
    };
  } finally {
    lock.releaseLock();
  }
}

/** Gambar satu halaman model (lihat susunAkhir_) ke sheet. Sel bergaya sama dikelompokkan supaya panggilan API sedikit. */
function gambarHalaman_(sh, h) {
  const lebar = h.lebar.length, tinggi = Math.max(1, h.sel.length);
  if (sh.getMaxColumns() < lebar) sh.insertColumnsAfter(sh.getMaxColumns(), lebar - sh.getMaxColumns());
  if (sh.getMaxRows() < tinggi) sh.insertRowsAfter(sh.getMaxRows(), tinggi - sh.getMaxRows());
  h.lebar.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  const nilai = h.sel.map(function (row) { const out = []; for (let c = 0; c < lebar; c++) out.push(row[c] && row[c].v != null ? row[c].v : ''); return out; });
  const semua = sh.getRange(1, 1, tinggi, lebar);
  semua.setValues(nilai.length ? nilai : [nilai]).setFontFamily(AKHIR_FONT).setFontSize(11).setVerticalAlignment('middle');
  sh.setHiddenGridlines(true);
  const grup = {}, a1 = function (r, c, n) { return sh.getRange(r + 1, c + 1, 1, n || 1).getA1Notation(); };
  h.sel.forEach(function (row, r) {
    row.forEach(function (s, c) {
      if (!s) return;
      if (s.gabung > 1) sh.getRange(r + 1, c + 1, 1, s.gabung).merge();
      const kunci = JSON.stringify([s.b, s.i, s.u, s.al, s.rp, s.pct, s.size, s.wrap, s.bg, s.bt, s.bb, s.bl, s.kotak]);
      (grup[kunci] = grup[kunci] || []).push(a1(r, c, s.gabung));
    });
  });
  const B = SpreadsheetApp.BorderStyle;
  Object.keys(grup).forEach(function (k) {
    const g = JSON.parse(k), rl = sh.getRangeList(grup[k]);
    if (g[0]) rl.setFontWeight('bold');
    if (g[1]) rl.setFontStyle('italic');
    if (g[2]) rl.setFontLine('underline');
    if (g[3]) rl.setHorizontalAlignment(g[3]);
    if (g[4]) rl.setNumberFormat(AKHIR_RP);
    if (g[5]) rl.setNumberFormat('0.##%');
    if (g[6]) rl.setFontSize(g[6]);
    if (g[7]) rl.setWrap(true);
    if (g[8]) rl.setBackground(g[8]);
    if (g[9]) rl.setBorder(true, null, null, null, null, null, '#000000', g[9] === 'tebal' ? B.SOLID_THICK : B.SOLID);
    if (g[10]) rl.setBorder(null, null, true, null, null, null, '#000000', g[10] === 'ganda' ? B.DOUBLE : g[10] === 'tebal' ? B.SOLID_THICK : B.SOLID);
    if (g[11]) rl.setBorder(null, true, null, null, null, null, '#000000', B.SOLID_MEDIUM);
    if (g[12]) rl.setBorder(true, true, true, true, null, null, '#000000', B.SOLID);
  });
  h.tinggi.forEach(function (x) { sh.setRowHeight(x[0] + 1, x[1]); });
}

// ---------------------------------------------------------------- logika murni

/** 'PERIODE JANUARI S/D DESEMBER 2025' / 'PER 31 DESEMBER 2025'; bulanan: 'PERIODE MARET 2026' / 'PER 31 MARET 2026'. */
function periodeAkhir_(p, tahun, jenis) {
  const bln = p.periode === 'Tahunan' ? 12 : p.periode;
  if (jenis === 'posisi') return 'PER ' + new Date(Date.UTC(tahun, bln, 0)).getUTCDate() + ' ' + AKHIR_BULAN[bln - 1] + ' ' + tahun;
  if (p.periode === 'Tahunan') return 'PERIODE JANUARI S/D DESEMBER ' + tahun;
  return 'PERIODE ' + (p.format === 'Dua Kolom' && bln > 1 ? 'JANUARI S/D ' : '') + AKHIR_BULAN[bln - 1] + ' ' + tahun;
}

/** Indeks kolom angka yang ditampilkan. Arus: Tahunan = akumulasi (D); bulanan = C, Dua Kolom = C & D. Neraca/rekon = C. */
function kolomAkhir_(tab, p) {
  if (TAB_ARUS.indexOf(tab) === -1) return [2];
  const k = kolomTampil_(p).arus;
  return [3, 4].filter(function (c) { return k[c]; }).map(function (c) { return c - 1; });
}

function angka_(x) { return typeof x === 'number' && isFinite(x) ? x : (x === '' || x == null ? null : (isFinite(Number(x)) && String(x).trim() !== '' ? Number(x) : null)); }

/**
 * Baris laporan biasa (judul baris 1-3, header baris 5, isi baris 6+): kolom B = uraian, kolom angka = kolom.
 * gaya: kepala (tebal tanpa angka) | rinci | jumlah (garis atas) | total (garis atas + garis ganda) | kosong.
 * Baris rinci & jumlah yang semua angkanya nol disembunyikan; kepala tanpa rincian terlihat ikut hilang; baris KONTROL dibuang.
 */
function barisAkhir_(v, b, kolom, awal, akhir) {
  const out = [];
  for (let r = awal == null ? 5 : awal; r < (akhir == null ? v.length : akhir); r++) {
    const teks = String(v[r][1] == null ? '' : v[r][1]).trim(), tebal = !!(b[r] && b[r][1]);
    if (/KONTROL/i.test(teks)) continue;
    const nilai = kolom.map(function (c) { return angka_(v[r][c]); });
    const adaAngka = nilai.some(function (n) { return n !== null; }), nol = nilai.every(function (n) { return !n; });
    if (!teks) { if (out.length && out[out.length - 1].gaya !== 'kosong') out.push({ gaya: 'kosong' }); continue; }
    let gaya = !adaAngka ? (tebal ? 'kepala' : 'teks') : !tebal ? 'rinci' : /^(JUMLAH|TOTAL BEBAN|BARANG TERSEDIA|JUMLAH YANG|HARGA PEROLEHAN)/i.test(teks) ? 'jumlah' : 'total';
    if ((gaya === 'rinci' || gaya === 'jumlah') && nol) continue;
    out.push({ teks: teks, nilai: nilai, gaya: gaya });
  }
  // rincian tanpa kepala yang ditutup "JUMLAH X" (mis. Beban Operasional + Beban Umum -> JUMLAH BEBAN USAHA) diberi kepala "X"
  for (let i = 0; i < out.length; i++) {
    const m = out[i].gaya === 'jumlah' && /^JUMLAH\s+(.+)$/i.exec(out[i].teks);
    if (!m) continue;
    let j = i;
    while (j > 0 && out[j - 1].gaya === 'rinci') j--;
    if (j < i && !(j > 0 && out[j - 1].gaya === 'kepala')) { out.splice(j, 0, { teks: m[1].toUpperCase(), gaya: 'kepala' }); i++; }
  }
  // kepala tanpa rincian sesudahnya (sampai kepala/total berikutnya) tidak ditampilkan
  const bersih = out.filter(function (x, i) {
    if (x.gaya !== 'kepala') return true;
    for (let j = i + 1; j < out.length; j++) {
      if (out[j].gaya === 'rinci' || out[j].gaya === 'teks') return true;
      if (out[j].gaya === 'kepala' || out[j].gaya === 'total' || out[j].gaya === 'jumlah') return false;
    }
    return false;
  });
  while (bersih.length && bersih[bersih.length - 1].gaya === 'kosong') bersih.pop();
  return bersih.filter(function (x, i) { return !(x.gaya === 'kosong' && (i === 0 || bersih[i - 1].gaya === 'kosong')); });
}

/** Kop laporan: nama perusahaan (besar), judul, periode, garis tebal. */
function kopAkhir_(sel, tinggi, nama, judul, periode, lebar) {
  [[nama, 20, 34], [judul, 14, 24], [periode, 12, 20]].forEach(function (x, i) {
    if (!x[0]) return;
    const row = [{ v: x[0], b: true, al: 'center', size: x[1], gabung: lebar, bb: i === 2 || (i === 1 && !periode) ? 'tebal' : '' }];
    tinggi.push([sel.length, x[2]]);
    sel.push(row);
  });
  sel.push([]);
}

/** Blok tanda tangan kanan bawah: KOTA, TANGGAL / NAMA PERUSAHAAN / (ruang) / nama penandatangan bergaris / JABATAN. */
function ttdAkhir_(sel, tinggi, profil, mulai, lebar) {
  const n = lebar - mulai, baris = function (v, opsi) { const row = []; row[mulai] = Object.assign({ v: v, b: true, al: 'center', gabung: n }, opsi || {}); sel.push(row); };
  sel.push([]);
  baris(String(profil.kotaTgl || '').toUpperCase());
  baris(String(profil.nama || '').toUpperCase());
  tinggi.push([sel.length, 60]); sel.push([]);
  baris(profil.penandatangan || '', { bb: 'tipis' });
  baris(String(profil.jabatan || 'DIREKTUR').toUpperCase());
}

/**
 * Halaman bertipe daftar (LR, HPP, Beban, Mutasi Kas, Ekuitas, Rekon, PPh 25): kolom A bintang, B uraian, C.. angka Rp.
 * bintang: undefined = baris rinci di bawah kepala diberi "*", true = semua rinci, false = tidak ada.
 * gaya tambahan 'tebal' = tebal tanpa garis.
 */
function halamanBiasa_(nama, judul, periode, baris, kolomLabel, profil, ttd, bintang) {
  const nK = Math.max(1, kolomLabel.length), lebar = 3 + nK, sel = [], tinggi = [];
  kopAkhir_(sel, tinggi, profil.nama, (profil.draft ? TANDA_DRAFT : '') + judul, periode, lebar);
  if (nK > 1) sel.push([null, null, null].concat(kolomLabel.map(function (k) { return { v: k, b: true, al: 'center', wrap: true }; })));
  let diKepala = false;
  const jarak = function () { if (sel.length && sel[sel.length - 1].length) sel.push([]); };
  baris.forEach(function (x) {
    if (x.gaya === 'kosong') { jarak(); diKepala = false; return; }
    if (x.gaya === 'kepala') { jarak(); diKepala = true; sel.push([{ v: x.teks, b: true, gabung: 3 }]); return; }
    if (x.gaya === 'teks') { sel.push([null, { v: x.teks, i: true, wrap: true, gabung: lebar - 1 }]); return; }
    const tebal = x.gaya !== 'rinci', garis = x.gaya === 'jumlah' || x.gaya === 'total';
    if (tebal) diKepala = false;
    const pakaiBintang = x.gaya === 'rinci' && (bintang === undefined ? diKepala : bintang);
    if (x.gaya === 'total') jarak(); // seperti contoh: LABA KOTOR, LABA USAHA dst. berdiri di antara baris kosong
    const row = pakaiBintang ? [{ v: '*', al: 'center' }, { v: x.teks, gabung: 2 }, null] : [{ v: x.teks, b: tebal, gabung: 3 }, null, null];
    x.nilai.forEach(function (n) { row.push({ v: n == null ? '' : n, rp: true, b: tebal, bt: garis ? 'tipis' : '', bb: x.gaya === 'total' ? 'ganda' : '' }); });
    sel.push(row);
    if (x.gaya === 'total' || x.gaya === 'jumlah') sel.push([]);
  });
  jarak();
  sel.push(Array.apply(null, Array(lebar)).map(function () { return { v: '', bb: 'tebal' }; }));
  if (ttd) ttdAkhir_(sel, tinggi, profil, 2, lebar);
  return { nama: nama, lebar: [28, 220, 130].concat(Array.apply(null, Array(nK)).map(function () { return 160; })), sel: sel, tinggi: tinggi };
}

/** Neraca dua sisi: Aktiva kiri, Kewajiban & Modal kanan, total sejajar di baris terakhir, garis tegak di tengah. */
function halamanNeraca_(baris, periode, profil) {
  const pisah = baris.findIndex(function (x) { return x.gaya === 'kepala' && /^KEWAJIBAN/i.test(x.teks); });
  const kiri = pisah === -1 ? baris : baris.slice(0, pisah), kanan = pisah === -1 ? [] : baris.slice(pisah);
  const ambilTotal = function (list) { const i = list.map(function (x) { return x.gaya; }).lastIndexOf('total'); return i === -1 ? [list, null] : [list.slice(0, i).concat(list.slice(i + 1)), list[i]]; };
  const L = ambilTotal(kiri.filter(function (x) { return x.gaya !== 'kosong'; })), R = ambilTotal(kanan.filter(function (x) { return x.gaya !== 'kosong'; }));
  const susun = function (list) { // sisipkan baris kosong sesudah setiap jumlah/total kelompok supaya mirip contoh
    const out = [];
    list.forEach(function (x) { if (x.gaya === 'kepala' && out.length) out.push(null); out.push(x); });
    return out;
  };
  const kr = susun(L[0]), kn = susun(R[0]), n = Math.max(kr.length, kn.length), sel = [], tinggi = [];
  kopAkhir_(sel, tinggi, profil.nama, (profil.draft ? TANDA_DRAFT : '') + 'NERACA', periode, 4);
  const sisi = function (x, kanan) {
    const g = kanan ? { bl: true } : {};
    if (!x) return [Object.assign({ v: '' }, g), { v: '' }];
    if (x.gaya === 'kepala') return [Object.assign({ v: x.teks + ' :', b: true, i: true, u: true }, g), { v: '' }];
    const tebal = x.gaya !== 'rinci';
    return [Object.assign({ v: x.teks, b: tebal }, g), { v: x.nilai[0] == null ? '' : x.nilai[0], rp: true, b: tebal, bt: tebal ? 'tipis' : '', bb: x.gaya === 'total' || x.gaya === 'jumlah' ? 'ganda' : '' }];
  };
  for (let i = 0; i < n; i++) sel.push(sisi(kr[i], false).concat(sisi(kn[i], true)));
  sel.push(sisi(null, false).concat(sisi(null, true)));
  sel.push(sisi(L[1], false).concat(sisi(R[1], true)));
  sel.push([0, 1, 2, 3].map(function () { return { v: '', bb: 'tebal' }; }));
  ttdAkhir_(sel, tinggi, profil, 2, 4);
  return { nama: 'NERACA', lebar: [250, 160, 250, 160], sel: sel, tinggi: tinggi };
}

/** BEBAN: tiap kelompok (kepala) jadi blok berjudul sendiri, seperti contoh "BEBAN OPERASIONAL" / "BEBAN UMUM & ADMINISTRASI". */
function halamanBeban_(baris, periode, kolomLabel, profil) {
  const blok = [];
  baris.forEach(function (x) {
    if (x.gaya === 'kepala') { blok.push({ judul: x.teks.toUpperCase(), baris: [] }); return; }
    if (x.gaya === 'kosong' || /^TOTAL BEBAN USAHA/i.test(x.teks)) return; // total gabungan sudah ada di Laba Rugi
    if (!blok.length) blok.push({ judul: 'RINCIAN BEBAN USAHA', baris: [] });
    blok[blok.length - 1].baris.push(x.gaya === 'rinci' ? x : Object.assign({}, x, { gaya: 'total' }));
  });
  const hasil = { nama: 'BEBAN', lebar: null, sel: [], tinggi: [] };
  blok.filter(function (k) { return k.baris.some(function (x) { return x.gaya === 'rinci'; }); }).forEach(function (k) {
    if (hasil.sel.length) hasil.sel.push([], []);
    const h = halamanBiasa_('BEBAN', k.judul, periode, k.baris, kolomLabel, profil, false, true), geser = hasil.sel.length;
    h.sel.forEach(function (row) { hasil.sel.push(row); });
    h.tinggi.forEach(function (t) { hasil.tinggi.push([t[0] + geser, t[1]]); });
    hasil.lebar = h.lebar;
  });
  return hasil.lebar ? hasil : null;
}

var AKHIR_BLN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Daftar aset tetap per kelompok (Inventaris/Kendaraan/...) dengan TOTAL per kelompok dan GRAND TOTAL. v = isi tab ASET_TETAP. */
function halamanAset_(v, p, profil) {
  const t = profil.tahun, bln = p.periode === 'Tahunan' ? 12 : p.periode;
  const akhir = new Date(Date.UTC(t, bln, 0)).getUTCDate() + ' ' + AKHIR_BULAN[bln - 1].slice(0, 3);
  const kepala = ['NO', 'JENIS BARANG', 'TAHUN PEROLEHAN', 'TARIF', 'HARGA PEROLEHAN', 'AKUM. PENY. PER 31 DES ' + (t - 1),
    'NILAI BUKU PER 31 DES ' + (t - 1), p.periode === 'Tahunan' ? 'PENYUSUTAN ' + t : 'PENYUSUTAN S/D ' + AKHIR_BULAN[bln - 1] + ' ' + t,
    'AKUM. PENY. PER ' + akhir + ' ' + t, 'NILAI BUKU PER ' + akhir + ' ' + t];
  const kolomAngka = [8, 9, 10, 13, 14, 15]; // I harga, J akum awal, K NB awal, N peny s.d. periode, O akum akhir, P NB akhir
  const grup = [], per = {};
  v.slice(1).forEach(function (r) {
    if (!String(r[5] || '').trim()) return;
    const g = String(r[1] || 'LAINNYA').trim().toUpperCase();
    if (!per[g]) { per[g] = []; grup.push(g); }
    per[g].push(r);
  });
  if (!grup.length) return null;
  const sel = [], tinggi = [], lebar = 10;
  kopAkhir_(sel, tinggi, profil.nama, (profil.draft ? TANDA_DRAFT : '') + 'DAFTAR ASET TETAP', periodeAkhir_(p, t, 'posisi'), lebar);
  sel.pop();
  tinggi.push([sel.length, 42]);
  sel.push(kepala.map(function (k) { return { v: k, b: true, al: 'center', wrap: true, bg: '#D9D9D9', kotak: true }; }));
  const jumlah = function (rows) { return kolomAngka.map(function (c) { return rows.reduce(function (s, r) { return s + (angka_(r[c]) || 0); }, 0); }); };
  const barisTotal = function (teks, n) {
    return [{ v: teks, b: true, al: 'center', gabung: 4, kotak: true, bt: 'tipis', bb: 'ganda' }, null, null, null]
      .concat(n.map(function (x) { return { v: x, rp: true, b: true, kotak: true, bb: 'ganda' }; }));
  };
  grup.forEach(function (g) {
    per[g].forEach(function (r, i) {
      const tgl = /^(\d{4})-(\d{2})/.exec(String(r[6] || ''));
      sel.push([{ v: i + 1, al: 'center', kotak: true }, { v: String(r[5]).toUpperCase(), kotak: true },
        { v: tgl ? AKHIR_BLN3[Number(tgl[2]) - 1] + '-' + tgl[1].slice(2) : '', al: 'center', kotak: true },
        { v: angka_(r[7]) == null ? '' : angka_(r[7]), pct: true, al: 'center', kotak: true }]
        .concat(kolomAngka.map(function (c) { return { v: angka_(r[c]) == null ? 0 : angka_(r[c]), rp: true, kotak: true }; })));
    });
    sel.push(barisTotal('TOTAL ' + g, jumlah(per[g])));
  });
  if (grup.length > 1) sel.push(barisTotal('GRAND TOTAL', jumlah([].concat.apply([], grup.map(function (g) { return per[g]; })))));
  return { nama: 'ASET_TETAP', lebar: [40, 240, 95, 60, 140, 140, 140, 140, 140, 140], sel: sel, tinggi: tinggi };
}

/**
 * Angsuran PPh 25 tahun berikutnya dari tab REKON_FISKAL (dicari dari teks uraian, bukan nomor baris).
 * Angsuran dibulatkan ke atas ke ratusan rupiah, seperti contoh (1.702.608 -> 1.702.700).
 */
function halamanPph25_(v, profil) {
  const cari = function (pola) { for (let r = 0; r < v.length; r++) if (pola.test(String(v[r][1] || ''))) return angka_(v[r][2]) || 0; return null; };
  const laba = cari(/^Laba Kena Pajak Pembulatan/i), terutang = cari(/^PPh Badan Terutang/i), dasar = cari(/^Dasar PPh Terutang/i);
  if (laba === null || terutang === null || dasar === null) return null;
  const k22 = cari(/^Kredit Pajak PPh Pasal 22/i) || 0, k23 = cari(/^Kredit Pajak PPh Pasal 23/i) || 0;
  const bulanan = Math.round(dasar / 12), angsuran = Math.ceil(dasar / 12 / 100) * 100, thn = profil.tahun + 1;
  const tarif = Math.round(profil.tarif * 10000) / 100;
  const baris = [
    { gaya: 'tebal', teks: 'Laba Sebelum Pajak (Fiskal, dibulatkan)', nilai: [laba] }, { gaya: 'kosong' },
    { gaya: 'kepala', teks: 'Pajak Terutang' },
    { gaya: 'rinci', teks: tarif + '% x Rp ' + format3_(laba), nilai: [terutang] },
    { gaya: 'jumlah', teks: 'Jumlah Pajak Terutang', nilai: [terutang] }];
  if (k22 || k23) {
    baris.push({ gaya: 'kosong' }, { gaya: 'kepala', teks: 'Dikurangi Kredit Pajak:' });
    if (k22) baris.push({ gaya: 'rinci', teks: 'PPh Pasal 22', nilai: [k22] });
    if (k23) baris.push({ gaya: 'rinci', teks: 'PPh Pasal 23', nilai: [k23] });
    baris.push({ gaya: 'jumlah', teks: 'Dasar Angsuran PPh Pasal 25', nilai: [dasar] });
  }
  baris.push({ gaya: 'kosong' }, { gaya: 'kepala', teks: 'Angsuran PPh Pasal 25 Tahun ' + thn },
    { gaya: 'rinci', teks: '      Rp ' + format3_(dasar) + '  : 12 bulan', nilai: [bulanan] }, { gaya: 'kosong' },
    { gaya: 'total', teks: 'Angsuran PPh Pasal 25 per bulan (dibulatkan)', nilai: [angsuran] });
  return halamanBiasa_('PPH_25', 'PERHITUNGAN ANGSURAN PPH PASAL 25 TAHUN ' + thn, '', baris, [''], profil, false, false);
}

/** 1234567 -> '1.234.567' (pemisah ribuan titik untuk teks di dalam uraian). */
function format3_(n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/** CALK: nomor, pos (tebal) dengan nilai di kanan bergaris, penjelasan (miring dibuang), rincian bertanda * dengan nilai di tengah. */
function halamanCalk_(v, b, periode, profil) {
  const sel = [], tinggi = [], lebar = 4;
  kopAkhir_(sel, tinggi, '', (profil.draft ? TANDA_DRAFT : '') + 'CATATAN ATAS LAPORAN KEUANGAN', periode, lebar);
  for (let r = 5; r < v.length; r++) {
    const no = String(v[r][0] || '').trim(), teks = String(v[r][1] == null ? '' : v[r][1]).trim(), n = angka_(v[r][2]), tebal = !!(b[r] && b[r][1]);
    if (!teks) continue;
    if (tebal) {
      if (sel.length > 4) sel.push([]);
      sel.push([{ v: no, b: true }, { v: teks, b: true, gabung: 2 }, null, n === null ? null : { v: n, rp: true, b: true, bt: 'tipis', bb: 'ganda' }]);
    } else if (n === null) {
      sel.push([null, { v: teks, wrap: true, gabung: 3 }]);
      tinggi.push([sel.length - 1, teks.length > 95 ? 34 : 20]);
    } else if (n) {
      sel.push([null, { v: '*   ' + teks }, { v: n, rp: true }]);
    }
  }
  return { nama: 'CALK', lebar: [36, 420, 150, 160], sel: sel, tinggi: tinggi };
}

/**
 * Semua halaman tampilan akhir dari isi tab (tab = { NAMA: { v, b } }). Urutan mengikuti AKHIR_TAB; PPh 25 sesudah Rekon.
 * Halaman model: { nama, lebar: [px], sel: [[{ v, b, i, u, al, rp, pct, size, wrap, bg, bt, bb, bl, kotak, gabung }]], tinggi: [[baris, px]] }.
 */
function susunAkhir_(tab, p, profil) {
  const out = [], tahunan = p.periode === 'Tahunan';
  AKHIR_TAB.forEach(function (t) {
    const d = tab[t[0]];
    if (!d || (!tahunan && AKHIR_TAHUNAN.indexOf(t[0]) !== -1)) return;
    const periode = periodeAkhir_(p, profil.tahun, t[2]);
    if (t[0] === 'ASET_TETAP') { const h = halamanAset_(d.v, p, profil); if (h) out.push(h); return; }
    if (t[0] === 'CALK') { out.push(halamanCalk_(d.v, d.b, periode, profil)); return; }
    const kolom = kolomAkhir_(t[0], p);
    const label = kolom.length > 1 ? kolom.map(function (c) { return String(d.v[4] ? d.v[4][c] : ''); }) : [''];
    if (t[0] === 'REKON_FISKAL') {
      const potong = d.v.findIndex(function (r) { return /^PERHITUNGAN ANGSURAN/i.test(String(r[1] || '')); });
      // seperti contoh: hanya PPh 29 bergaris ganda, laba lain cukup tebal; catatan teknis template dibuang dari uraian
      const br = barisAkhir_(d.v, d.b, [2], 5, potong === -1 ? d.v.length : potong), akhir = br.map(function (x) { return x.gaya; }).lastIndexOf('total');
      out.push(halamanBiasa_(t[0], t[1], periode, br.map(function (x, i) {
        return x.teks ? Object.assign({}, x, { teks: x.teks.replace(/\s*\((Sesuai Tarif[^)]*|Ribuan[^)]*|Menambah[^)]*|Mengurangi[^)]*)\)/i, ''), gaya: x.gaya === 'total' && i !== akhir ? 'tebal' : x.gaya }) : x;
      }), [''], profil, true));
      const pph = halamanPph25_(d.v, profil);
      if (pph) out.push(pph);
      return;
    }
    const baris = barisAkhir_(d.v, d.b, kolom);
    if (!baris.some(function (x) { return x.nilai && x.nilai.some(function (n) { return n; }); })) return; // laporan kosong tidak dicetak
    if (t[0] === 'NERACA') { out.push(halamanNeraca_(baris, periode, profil)); return; }
    if (t[0] === 'BEBAN') { const h = halamanBeban_(baris, periode, label, profil); if (h) out.push(h); return; }
    out.push(halamanBiasa_(t[0], t[1], periode, baris, label, profil, t[3]));
  });
  return out;
}

if (typeof module !== 'undefined') {
  module.exports = { periodeAkhir_: periodeAkhir_, kolomAkhir_: kolomAkhir_, barisAkhir_: barisAkhir_, halamanBiasa_: halamanBiasa_,
    halamanNeraca_: halamanNeraca_, halamanBeban_: halamanBeban_, halamanAset_: halamanAset_, halamanPph25_: halamanPph25_,
    halamanCalk_: halamanCalk_, susunAkhir_: susunAkhir_, format3_: format3_ };
}
