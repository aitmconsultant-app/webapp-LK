/**
 * Tahap 1.5 - Input transaksi manual: KAS, BANK, JM, REGISTER_BELI, REGISTER_JUAL.
 * Semua validasi dijalankan di server. Baris tidak pernah dihapus: edit/batal = tandai "Batal" + catat _LOG klien.
 * Fungsi berakhiran _ adalah logika murni (tanpa layanan Google) dan diuji di tests/transaksi.test.js.
 */
var INPUT_MAX_ROW = 3000; // sama dengan template: rumus bawaan terpasang s.d. baris ini
// Indeks kolom 0-based. rumus = kolom berisi rumus bawaan template, tidak boleh ditimpa.
var LAYOUT = {
  KAS: { label: 'KAS', no: 2, status: 8, sumber: 9, link: 10, lebar: 13, rumus: [4] },
  BANK: { label: 'BANK', no: 2, status: 8, sumber: 9, link: 10, lebar: 13, rumus: [4] },
  JM: { label: 'JM', no: 2, status: 8, sumber: 9, link: 10, lebar: 13, rumus: [4] },
  REGISTER_BELI: { label: 'Register Beli', no: 2, status: 14, sumber: 15, link: 16, lebar: 17, rumus: [5, 6, 9, 12] },
  REGISTER_JUAL: { label: 'Register Jual', no: 2, status: 17, sumber: 18, link: 19, lebar: 20, rumus: [6, 7, 10, 13] }
};
var CARA_BAYAR = ['Kas', 'Bank', 'Kredit'];
var BARANG_BARU = '__BARU__'; // nilai pilihan "+ Tambah barang baru" di form register
var BARANG_MAX_ROW = 500;     // rumus template (MUTASI_STOK, F Nilai_Awal) hanya membaca MASTER_BARANG baris 2..500
var SUMBER_NOTA = ['OCR', 'BULK']; // kolom Sumber: OCR = satu nota, BULK = dari unggah banyak nota sekaligus
var KOL_ALIAS = 9;            // kolom J MASTER_BARANG/MASTER_ITEM: nama di nota yang sudah dipetakan ke barang ini

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

function daftarKlienAktif(sesi) {
  const u = wajibAktif_(sesi);
  return klienRows_().filter(function (r) { return String(r[7]).toLowerCase() === 'aktif' && bolehKlien_(u, r[0]); })
    .map(function (r) { return { id: String(r[0]), nama: String(r[1]), jenis: String(r[3]), tahun: String(r[4]) }; });
}

/** Dimuat sekali per klien: COA aktif, barang aktif, dan saran per pihak. */
function muatDataInput(sesi, idKlien) {
  wajibAkses(sesi, idKlien);
  return dataKlien_(bukaKlien_(idKlien));
}

function dataKlien_(ss) {
  const hasil = {
    tahun: tahunBuku_(ss),
    jenis: String(ss.getSheetByName('PROFIL').getRange('B10').getValue()).toUpperCase(),
    coa: bacaCoa_(ss).aktif,
    barang: bacaBarang_(ss),
    saran: {}
  };
  Object.keys(LAYOUT).forEach(function (nama) {
    const sh = ss.getSheetByName(nama);
    if (sh) hasil.saran[nama] = hitungSaran_(nama, bacaIsi_(sh));
  });
  return hasil;
}

function ambilTransaksi(sesi, idKlien, sheet, noBukti) {
  wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const sh = sheetInput_(ss, sheet);
  wajibBukanAuto_(noBukti);
  const tz = ss.getSpreadsheetTimeZone();
  const baris = bacaIsi_(sh).filter(function (r) { return cocokAktif_(r, sheet, noBukti); });
  if (!baris.length) throw new Error('Bukti "' + noBukti + '" tidak ditemukan atau sudah dibatalkan di ' + LAYOUT[sheet].label + '.');
  return keForm_(sheet, baris.map(function (r) { return r.map(function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v; }); }));
}

/** data.editNoBukti terisi = mode edit: versi lama ditandai Batal lalu versi baru ditulis. */
function simpanTransaksi(sesi, idKlien, data) {
  const email = wajibAkses(sesi, idKlien);
  const ss = bukaKlien_(idKlien);
  const sheet = String((data || {}).sheet || '');
  const sh = sheetInput_(ss, sheet);
  if (LAYOUT[sheet].lebar === 13) pastikanKolomPihak_(sh);
  const edit = String(data.editNoBukti || '').trim();
  if (edit) wajibBukanAuto_(edit);
  const link = data.notaFileId ? linkNota_(idKlien, data.notaFileId) : '';
  const L = LAYOUT[sheet];

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    const isi = bacaIsi_(sh);
    const lama = edit ? barisAktif_(isi, sheet, edit) : [];
    if (edit && !lama.length) throw new Error('Bukti "' + edit + '" yang akan diedit tidak ditemukan atau sudah dibatalkan.');
    // Barang baru / nama nota dipetakan ke barang lama: dihitung dulu, ditulis ke master hanya setelah validasi lolos.
    const shB = L.lebar === 13 ? null : sheetBarang_(ss);
    if (shB && shB.getMaxColumns() <= KOL_ALIAS) shB.insertColumnsAfter(shB.getMaxColumns(), KOL_ALIAS + 1 - shB.getMaxColumns());
    const isiB = shB ? shB.getRange(1, 1, Math.min(BARANG_MAX_ROW, shB.getMaxRows()), Math.max(KOL_ALIAS + 1, shB.getLastColumn())).getValues() : [];
    const siap = L.lebar === 13 ? { baris: data.baris, baru: [], alias: [] }
      : siapkanBarang_(data.baris || [], barangDariIsi_(isiB), isiB.slice(1).map(function (r) { return String(r[0]).trim(); }));
    const aktifB = setDari_(barangDariIsi_(isiB));
    siap.baru.forEach(function (b) { aktifB[b.kode] = true; });
    const norm = validasiTransaksi_(Object.assign({}, data, { baris: siap.baris }), {
      tahun: tahunBuku_(ss),
      akunAktif: bacaCoa_(ss).set,
      barangAktif: aktifB,
      buktiAktif: buktiAktif_(isi, sheet, edit)
    });
    const tz = ss.getSpreadsheetTimeZone();
    const ymd = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v); };
    const tahun = tahunBuku_(ss);
    wajibTerbuka_(bacaConfig_(ss), [norm.tanggal].concat(lama.map(function (x) { return x.nilai[1]; }))
      .map(function (v) { return bulanDari_(ymd(v), tahun); }));
    // Sumber OCR/BULK hanya bila ada file nota; edit tanpa nota baru mempertahankan sumber & link versi lama.
    if (siap.baru.length || siap.alias.length) tulisBarang_(shB, isiB, siap);
    norm.sumber = link ? (SUMBER_NOTA.indexOf(data.sumber) !== -1 ? data.sumber : 'WEBAPP') : lama.length ? String(lama[0].nilai[L.sumber] || 'WEBAPP') : 'WEBAPP';
    norm.linkBukti = link || (lama.length ? String(lama[0].nilai[L.link] || '') : '');
    const tgl = function (s) { return s ? Utilities.parseDate(s, tz, 'yyyy-MM-dd') : ''; }; // tanggal murni di zona sheet (tanpa jam)
    const rows = bangunBaris_(norm, 'TX-' + new Date().getTime(), tgl);

    let awal = isi.length + 2; // isi dibaca dari baris 2 s.d. baris terakhir yang kolom A-nya terisi
    if (awal + rows.length - 1 > INPUT_MAX_ROW) {
      throw new Error('Tab ' + LAYOUT[sheet].label + ' sudah penuh (rumus template hanya sampai baris ' + INPUT_MAX_ROW + '). Hubungi pengembang.');
    }
    tulisBaris_(sh, awal, rows, LAYOUT[sheet].rumus);
    // Versi lama baru dibatalkan setelah versi baru tertulis, supaya gagal di tengah tidak menghilangkan transaksi.
    lama.forEach(function (x) { sh.getRange(x.baris, LAYOUT[sheet].status + 1).setValue('Batal'); });

    catatLog_(ss, email, edit ? 'edit' : 'tambah', sheet, awal + '-' + (awal + rows.length - 1),
      lama.length ? JSON.stringify(lama.map(function (x) { return x.nilai; })) : '', JSON.stringify(rows),
      String(data.alasan || ''));
    SpreadsheetApp.flush();
    return { noBukti: norm.noBukti, jumlahBaris: rows.length, edit: !!edit,
      barangBaru: siap.baru.map(function (b) { return b.kode + ' - ' + b.nama; }) };
  } finally {
    lock.releaseLock();
  }
}

function batalTransaksi(sesi, idKlien, sheet, noBukti, alasan) {
  const email = wajibAkses(sesi, idKlien);
  alasan = String(alasan || '').trim();
  if (!alasan) throw new Error('Alasan pembatalan wajib diisi.');
  wajibBukanAuto_(noBukti);
  const ss = bukaKlien_(idKlien);
  const sh = sheetInput_(ss, sheet);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    const lama = barisAktif_(bacaIsi_(sh), sheet, String(noBukti || '').trim());
    if (!lama.length) throw new Error('Bukti "' + noBukti + '" tidak ditemukan atau sudah dibatalkan.');
    const tz = ss.getSpreadsheetTimeZone(), tahun = tahunBuku_(ss);
    wajibTerbuka_(bacaConfig_(ss), lama.map(function (x) {
      return bulanDari_(x.nilai[1] instanceof Date ? Utilities.formatDate(x.nilai[1], tz, 'yyyy-MM-dd') : String(x.nilai[1]), tahun);
    }));
    lama.forEach(function (x) { sh.getRange(x.baris, LAYOUT[sheet].status + 1).setValue('Batal'); });
    catatLog_(ss, email, 'batal', sheet, lama.map(function (x) { return x.baris; }).join(','),
      JSON.stringify(lama.map(function (x) { return x.nilai; })), 'Batal', alasan);
    SpreadsheetApp.flush();
    return { noBukti: noBukti, jumlahBaris: lama.length };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Sebelum simpan banyak draft: tandai nomor bukti yang sudah dipakai (pasti ditolak server) dan bukti lain yang mirip
 * (tanggal + total sama, pihak sama atau kosong) = kemungkinan nota yang sama terunggah dua kali dengan nomor berbeda.
 * drafts = [{ sheet, noBukti, tanggal 'yyyy-MM-dd', pihak, baris }]. Hanya membaca, tidak menulis apa pun.
 */
function cekDobel(sesi, idKlien, drafts) {
  wajibAkses(sesi, idKlien);
  if (!Array.isArray(drafts) || drafts.length > 500) throw new Error('Daftar draft tidak valid (maksimal 500).'); // rekening koran: 1 baris = 1 draft
  const ss = bukaKlien_(idKlien), tz = ss.getSpreadsheetTimeZone(), isi = {};
  const tglStr = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim(); };
  return drafts.map(function (d) {
    const sheet = String((d || {}).sheet || '');
    if (!LAYOUT[sheet]) return { noSama: false, mirip: [] };
    if (!isi[sheet]) { const sh = ss.getSheetByName(sheet); isi[sheet] = sh ? bacaIsi_(sh) : []; }
    return { noSama: !!buktiAktif_(isi[sheet], sheet, '')[normBukti_(d.noBukti)], mirip: buktiMirip_(isi[sheet], sheet, d, tglStr) };
  });
}

// ---------------------------------------------------------------- akses spreadsheet

/** Baris KLIEN disimpan sementara di cache (CACHE_DETIK) supaya tiap klik tidak membuka MASTER_ADMIN. */
function klienRows_() {
  const cache = CacheService.getScriptCache();
  const isi = cache.get('klienRows');
  if (isi) return JSON.parse(isi);
  const id = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!id) throw new Error('Sistem belum disiapkan. Jalankan setupAwal() terlebih dahulu.');
  const rows = SpreadsheetApp.openById(id).getSheetByName('KLIEN').getDataRange().getValues().slice(1);
  try { cache.put('klienRows', JSON.stringify(rows), CACHE_DETIK); } catch (e) {} // > 100 KB: jalan tanpa cache
  return rows;
}

/** Panggil setiap kali sheet KLIEN diubah dari kode. Edit manual di sheet terbaca paling lambat CACHE_DETIK kemudian. */
function hapusCacheKlien_() {
  CacheService.getScriptCache().remove('klienRows');
}

function klienRow_(idKlien) {
  const r = klienRows_().filter(function (x) { return String(x[0]) === String(idKlien); })[0];
  if (!r) throw new Error('Klien tidak ditemukan. Pilih klien dari daftar.');
  if (String(r[7]).toLowerCase() !== 'aktif') throw new Error('Klien "' + r[1] + '" tidak aktif.');
  return r;
}

function bukaKlien_(idKlien) {
  const r = klienRow_(idKlien);
  try { return SpreadsheetApp.openById(String(r[5])); } catch (e) {
    throw new Error('Spreadsheet klien "' + r[1] + '" tidak bisa dibuka. Periksa apakah file masih ada di Drive.');
  }
}

function sheetInput_(ss, sheet) {
  if (!LAYOUT[sheet]) throw new Error('Jenis input tidak dikenal. Pilih KAS, BANK, JM, Register Beli, atau Register Jual.');
  const sh = ss.getSheetByName(sheet);
  if (!sh) throw new Error('Klien ini tidak memiliki tab ' + LAYOUT[sheet].label + ' (register hanya ada di modul Dagang dan Manufaktur).');
  return sh;
}

function tahunBuku_(ss) {
  const t = Number(ss.getSheetByName('PROFIL').getRange('B12').getValue());
  if (!(t >= 2000 && t <= 2100)) throw new Error('Tahun buku di PROFIL!B12 belum diisi dengan benar.');
  return t;
}

/** Baris data dari baris 2 s.d. baris terakhir yang kolom A (ID_Tx) terisi. */
function bacaIsi_(sh) {
  const lebar = sh.getLastColumn();
  const a = sh.getRange(2, 1, Math.min(INPUT_MAX_ROW, sh.getMaxRows()) - 1, 1).getValues();
  let n = 0;
  for (let i = 0; i < a.length; i++) if (String(a[i][0]).trim() !== '') n = i + 1;
  return n ? sh.getRange(2, 1, n, lebar).getValues() : [];
}

function bacaCoa_(ss) {
  const sh = ss.getSheetByName('COA');
  if (!sh) throw new Error('Tab COA tidak ditemukan di spreadsheet klien.');
  const aktif = sh.getDataRange().getValues().slice(1).filter(function (r) {
    return String(r[0]).trim() && String(r[7]).trim().toLowerCase() === 'aktif';
  }).map(function (r) { return { kode: String(r[0]).trim(), nama: String(r[1]), kasBank: String(r[3]) === 'Kas & Setara Kas' }; });
  return { aktif: aktif, set: setDari_(aktif) };
}

function sheetBarang_(ss) { return ss.getSheetByName('MASTER_BARANG') || ss.getSheetByName('MASTER_ITEM'); }

function bacaBarang_(ss) {
  const sh = sheetBarang_(ss);
  return sh ? barangDariIsi_(sh.getDataRange().getValues()) : [];
}

/** Tulis barang baru di baris kosong pertama (kolom F rumus dilewati) dan tambahkan alias nama nota di kolom J. */
function tulisBarang_(sh, isiB, siap) {
  if (!sh) throw new Error('Klien ini tidak memiliki tab MASTER_BARANG.');
  if (siap.alias.length && String(isiB[0][KOL_ALIAS] || '').trim() === '') sh.getRange(1, KOL_ALIAS + 1).setValue('Alias_Nota').setFontWeight('bold');
  siap.alias.forEach(function (a) {
    for (let i = 1; i < isiB.length; i++) if (String(isiB[i][0]).trim() === a.kode) {
      const lama = String(isiB[i][KOL_ALIAS] || '').trim();
      isiB[i][KOL_ALIAS] = lama ? lama + '; ' + a.alias : a.alias;
      sh.getRange(i + 1, KOL_ALIAS + 1).setValue(teksAman_(isiB[i][KOL_ALIAS]));
      return;
    }
  });
  let i = 1;
  siap.baru.forEach(function (b) {
    while (i < isiB.length && String(isiB[i][0]).trim() !== '') i++;
    if (i >= BARANG_MAX_ROW) throw new Error('MASTER_BARANG penuh (maksimal ' + (BARANG_MAX_ROW - 1) + ' barang, batas rumus template).');
    sh.getRange(i + 1, 1, 1, 3).setValues([[b.kode, teksAman_(b.nama), teksAman_(b.satuan)]]);
    sh.getRange(i + 1, 4, 1, 2).setValues([[0, 0]]);
    sh.getRange(i + 1, 8).setValue('Aktif');
    if (b.alias) sh.getRange(i + 1, KOL_ALIAS + 1).setValue(teksAman_(b.alias));
    isiB[i][0] = b.kode;
  });
}

function pastikanKolomPihak_(sh) {
  // Klien yang dibuat dari template sebelum Tahap 1.5 belum punya kolom M "Pihak".
  const h = sh.getRange(1, 13);
  if (String(h.getValue()).trim() === '') h.setValue('Pihak').setFontWeight('bold');
  else if (String(h.getValue()).trim() !== 'Pihak') throw new Error('Kolom M di tab ' + sh.getName() + ' bukan "Pihak". Periksa struktur sheet.');
}

/** Tulis per segmen kolom supaya kolom rumus bawaan tidak tertimpa. */
function tulisBaris_(sh, awal, rows, rumus) {
  segmen_(rows[0].length, rumus).forEach(function (s) {
    sh.getRange(awal, s[0] + 1, rows.length, s[1] - s[0]).setValues(rows.map(function (r) { return r.slice(s[0], s[1]); }));
  });
}

function catatLog_(ss, email, aksi, tab, baris, lama, baru, alasan) {
  const log = ss.getSheetByName('_LOG');
  if (!log) throw new Error('Tab _LOG tidak ditemukan di spreadsheet klien.');
  const potong = function (s) { return s.length > 45000 ? s.slice(0, 45000) + '...' : s; }; // batas 50rb karakter per sel
  log.appendRow([new Date(), email, aksi, tab, String(baris), teksAman_(potong(lama)), teksAman_(potong(baru)), teksAman_(alasan)]);
}

// ---------------------------------------------------------------- logika murni

/** Anti formula-injection & jaga tipe teks: awalan ' membuat Sheets menyimpan isi apa adanya sebagai teks. */
function teksAman_(v) {
  const s = String(v == null ? '' : v).trim();
  return s === '' ? '' : "'" + s;
}

/** Barang aktif dari isi tab master (baris 1 = header). alias = nama di nota yang pernah dipetakan ke barang ini. */
function barangDariIsi_(isi) {
  return isi.slice(1).filter(function (r) {
    return String(r[0]).trim() && String(r[7]).trim().toLowerCase() === 'aktif';
  }).map(function (r) {
    return { kode: String(r[0]).trim(), nama: String(r[1]),
      alias: String(r[KOL_ALIAS] || '').split(';').map(function (x) { return x.trim(); }).filter(String) };
  });
}

/**
 * Baris form register -> kodeBarang final. "__BARU__" + namaBaru = barang baru (kode BRG-nnn berikutnya; nama yang
 * sudah ada dipakai ulang, tidak dobel). Barang lama dipilih untuk nama nota yang belum dikenal = alias, supaya
 * nota berikutnya langsung cocok. semuaKode = kode di master termasuk nonaktif (agar nomor tidak bentrok).
 */
function siapkanBarang_(baris, barang, semuaKode) {
  const kunci = function (s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); };
  const kenal = {};
  barang.forEach(function (b) { kenal[kunci(b.nama)] = b.kode; b.alias.forEach(function (a) { kenal[kunci(a)] = b.kode; }); });
  let no = semuaKode.reduce(function (m, k) { const x = /^BRG-(\d+)$/i.exec(k); return x ? Math.max(m, +x[1]) : m; }, 0);
  const baru = [], alias = [];
  const out = baris.map(function (b, i) {
    b = Object.assign({}, b);
    const nota = String(b.namaOcr || '').trim();
    if (b.kodeBarang === BARANG_BARU) {
      const nama = String(b.namaBaru || '').trim().replace(/\s+/g, ' ');
      if (!nama) throw new Error('Baris ' + (i + 1) + ': nama barang baru wajib diisi.');
      if (nama.length > 100) throw new Error('Baris ' + (i + 1) + ': nama barang maksimal 100 karakter.');
      if (!kenal[kunci(nama)]) {
        kenal[kunci(nama)] = 'BRG-' + ('00' + (++no)).slice(-3);
        const item = { kode: kenal[kunci(nama)], nama: nama, satuan: String(b.satuanBaru || '').trim() };
        if (nota && kunci(nota) !== kunci(nama)) { item.alias = nota; kenal[kunci(nota)] = item.kode; }
        baru.push(item);
      }
      b.kodeBarang = kenal[kunci(nama)];
    } else if (b.kodeBarang && nota && !kenal[kunci(nota)]) {
      alias.push({ kode: String(b.kodeBarang).trim(), alias: nota });
      kenal[kunci(nota)] = String(b.kodeBarang).trim();
    }
    delete b.namaBaru; delete b.satuanBaru; delete b.namaOcr;
    return b;
  });
  return { baris: out, baru: baru, alias: alias };
}

function setDari_(list) {
  const o = {};
  list.forEach(function (x) { o[x.kode] = true; });
  return o;
}

/** [[mulai, akhir)] kolom yang boleh ditulis, melompati kolom rumus. */
function segmen_(lebar, rumus) {
  const out = [];
  let mulai = null;
  for (let c = 0; c <= lebar; c++) {
    const tulis = c < lebar && rumus.indexOf(c) === -1;
    if (tulis && mulai === null) mulai = c;
    if (!tulis && mulai !== null) { out.push([mulai, c]); mulai = null; }
  }
  return out;
}

function wajibBukanAuto_(noBukti) {
  if (/^AUTO-/i.test(String(noBukti || '').trim())) throw new Error('Jurnal otomatis (AUTO-...) tidak bisa diedit/dibatalkan manual. Jalankan ulang dari halaman Proses.');
}

/** Ringkasan pembanding satu bukti: total jurnal = jumlah debet; register = jumlah qty x harga + PPN. */
function totalBukti_(sheet, baris) {
  const jurnal = LAYOUT[sheet].lebar === 13;
  return Math.round(baris.reduce(function (t, b) {
    return t + (jurnal ? (Number(b.debet) || 0) : (Number(b.qty) || 0) * (Number(b.harga) || 0) + (Number(b.ppn) || 0));
  }, 0) * 100) / 100;
}

/** No. bukti aktif lain di tab yang sama dengan tanggal & total sama, pihak sama (atau salah satu kosong). AUTO-* diabaikan. */
function buktiMirip_(isi, sheet, draft, tglStr) {
  const L = LAYOUT[sheet], jurnal = L.lebar === 13;
  const kol = jurnal ? { pihak: 12, debet: 6 } : sheet === 'REGISTER_BELI' ? { pihak: 3, qty: 7, harga: 8, ppn: 10 } : { pihak: 4, qty: 8, harga: 9, ppn: 11 };
  const per = {};
  isi.forEach(function (r) {
    const no = normBukti_(r[L.no]);
    if (!no || String(r[0]).indexOf('AUTO-') === 0 || String(r[L.status]).trim().toLowerCase() === 'batal') return;
    const p = per[no] || (per[no] = { no: String(r[L.no]).trim(), tanggal: tglStr(r[1]), pihak: String(r[kol.pihak] || '').trim().toLowerCase(), baris: [] });
    p.baris.push(jurnal ? { debet: r[kol.debet] } : { qty: r[kol.qty], harga: r[kol.harga], ppn: r[kol.ppn] });
  });
  const tgl = String(draft.tanggal || '').trim(), pihak = String(draft.pihak || '').trim().toLowerCase();
  const total = totalBukti_(sheet, draft.baris || []), sendiri = normBukti_(draft.noBukti);
  if (!tgl || !total) return [];
  return Object.keys(per).filter(function (no) {
    const p = per[no];
    return no !== sendiri && p.tanggal === tgl && totalBukti_(sheet, p.baris) === total && (!pihak || !p.pihak || p.pihak === pihak);
  }).map(function (no) { return per[no].no; });
}

function normBukti_(s) { return String(s == null ? '' : s).trim().toUpperCase(); }

function cocokAktif_(r, sheet, noBukti) {
  const L = LAYOUT[sheet];
  return normBukti_(r[L.no]) === normBukti_(noBukti) && String(r[L.status]).trim().toLowerCase() !== 'batal';
}

function barisAktif_(isi, sheet, noBukti) {
  const out = [];
  isi.forEach(function (r, i) { if (cocokAktif_(r, sheet, noBukti)) out.push({ baris: i + 2, nilai: r }); });
  return out;
}

function buktiAktif_(isi, sheet, kecuali) {
  const o = {};
  isi.forEach(function (r) {
    const L = LAYOUT[sheet];
    const no = normBukti_(r[L.no]);
    if (no && no !== normBukti_(kecuali) && String(r[L.status]).trim().toLowerCase() !== 'batal') o[no] = true;
  });
  return o;
}

function angka_(v, nama, bolehNol) {
  if (v === '' || v == null) { if (bolehNol) return 0; throw new Error(nama + ' wajib diisi.'); }
  const n = Number(v);
  if (!isFinite(n)) throw new Error(nama + ' harus berupa angka.');
  if (bolehNol ? n < 0 : n <= 0) throw new Error(nama + (bolehNol ? ' tidak boleh negatif.' : ' harus lebih dari 0.'));
  return Math.round(n * 100) / 100;
}

function tanggal_(s, nama, tahun) {
  s = String(s || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(nama + ' wajib diisi dengan format tanggal yang benar.');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error(nama + ' tidak valid: ' + s + '.');
  if (tahun && +m[1] !== tahun) throw new Error(nama + ' harus di dalam tahun buku ' + tahun + ' (1 Januari - 31 Desember ' + tahun + ').');
  return s;
}

/**
 * ctx = { tahun, akunAktif: {kode:true}, barangAktif: {kode:true}, buktiAktif: {NO_BUKTI:true} }.
 * Kembalian: data bersih siap ditulis. Melempar Error berbahasa Indonesia.
 */
function validasiTransaksi_(data, ctx) {
  data = data || {};
  const sheet = String(data.sheet || '');
  const L = LAYOUT[sheet];
  if (!L) throw new Error('Jenis input tidak dikenal.');
  const jurnal = L.lebar === 13;
  const labelNo = sheet === 'REGISTER_JUAL' ? 'No. invoice' : 'No. bukti';

  const noBukti = String(data.noBukti || '').trim();
  if (!noBukti) throw new Error(labelNo + ' wajib diisi.');
  if (/^AUTO-/i.test(noBukti)) throw new Error(labelNo + ' berawalan "AUTO-" dipakai jurnal otomatis (halaman Proses). Gunakan nomor lain.');
  if (ctx.buktiAktif[normBukti_(noBukti)]) throw new Error(labelNo + ' "' + noBukti + '" sudah dipakai di ' + L.label + '. Gunakan nomor lain, atau edit bukti tersebut.');
  const out = { sheet: sheet, noBukti: noBukti, tanggal: tanggal_(data.tanggal, 'Tanggal', ctx.tahun), pihak: String(data.pihak || '').trim() };

  const baris = (data.baris || []).filter(function (b) { // baris kosong total diabaikan
    return b && Object.keys(b).some(function (k) { return String(b[k] == null ? '' : b[k]).trim() !== ''; });
  });

  if (jurnal) {
    out.uraian = String(data.uraian || '').trim();
    if (!out.uraian) throw new Error('Uraian wajib diisi.');
    out.catatan = String(data.catatan || '').trim();
    if (baris.length < 2) throw new Error('Jurnal minimal 2 baris (satu debet dan satu kredit).');
    let totD = 0, totK = 0;
    out.baris = baris.map(function (b, i) {
      const ke = 'Baris ' + (i + 1) + ': ';
      const akun = String(b.akun || '').trim().split(' ')[0];
      if (!akun) throw new Error(ke + 'akun wajib dipilih.');
      if (!ctx.akunAktif[akun]) throw new Error(ke + 'akun ' + akun + ' tidak ada di COA klien atau sudah nonaktif.');
      const d = angka_(b.debet, ke + 'Debet', true), k = angka_(b.kredit, ke + 'Kredit', true);
      if ((d > 0) === (k > 0)) throw new Error(ke + 'isi salah satu saja: Debet atau Kredit, dengan nilai lebih dari 0.');
      totD += d; totK += k;
      return { akun: akun, debet: d, kredit: k };
    });
    if (Math.round(totD * 100) !== Math.round(totK * 100)) {
      throw new Error('Jurnal tidak seimbang: total Debet ' + totD.toLocaleString('id-ID') + ' ≠ total Kredit ' + totK.toLocaleString('id-ID') + '.');
    }
    return out;
  }

  const labelPihak = sheet === 'REGISTER_BELI' ? 'Supplier' : 'Customer';
  if (!out.pihak) throw new Error(labelPihak + ' wajib diisi.');
  out.caraBayar = String(data.caraBayar || '').trim();
  if (CARA_BAYAR.indexOf(out.caraBayar) === -1) throw new Error('Cara bayar wajib dipilih: ' + CARA_BAYAR.join(', ') + '.');
  if (sheet === 'REGISTER_JUAL') {
    out.noFaktur = String(data.noFaktur || '').trim();
    out.noBukpot = String(data.noBukpot || '').trim();
    out.tglBukpot = String(data.tglBukpot || '').trim() ? tanggal_(data.tglBukpot, 'Tanggal bukpot') : '';
  }
  if (!baris.length) throw new Error('Isi minimal 1 baris barang.');
  out.baris = baris.map(function (b, i) {
    const ke = 'Baris ' + (i + 1) + ': ';
    const kode = String(b.kodeBarang || '').trim().split(' ')[0];
    if (!kode) throw new Error(ke + 'kode barang wajib dipilih.');
    if (!ctx.barangAktif[kode]) throw new Error(ke + 'barang ' + kode + ' tidak ada di master barang atau sudah nonaktif.');
    return { kodeBarang: kode, qty: angka_(b.qty, ke + 'Qty'), harga: angka_(b.harga, ke + 'Harga satuan'),
      ppn: angka_(b.ppn, ke + 'PPN', true), pph22: angka_(b.pph22, ke + 'PPh 22', true) };
  });
  return out;
}

/** Ubah data bersih menjadi baris sheet; null = kolom rumus (dilewati saat menulis). tgl(s) mengubah 'yyyy-MM-dd' jadi nilai sel. */
function bangunBaris_(n, idDasar, tgl) {
  const sumber = SUMBER_NOTA.indexOf(n.sumber) !== -1 ? n.sumber : 'WEBAPP', link = teksAman_(n.linkBukti);
  return n.baris.map(function (b, i) {
    const id = idDasar + '-' + (i + 1);
    if (n.sheet === 'REGISTER_BELI') {
      return [id, tgl(n.tanggal), teksAman_(n.noBukti), teksAman_(n.pihak), teksAman_(b.kodeBarang), null, null,
        b.qty, b.harga, null, b.ppn, b.pph22, null, n.caraBayar, 'Aktif', sumber, link];
    }
    if (n.sheet === 'REGISTER_JUAL') {
      return [id, tgl(n.tanggal), teksAman_(n.noBukti), teksAman_(n.noFaktur), teksAman_(n.pihak), teksAman_(b.kodeBarang), null, null,
        b.qty, b.harga, null, b.ppn, b.pph22, null, teksAman_(n.noBukpot), tgl(n.tglBukpot), n.caraBayar, 'Aktif', sumber, link];
    }
    return [id, tgl(n.tanggal), teksAman_(n.noBukti), teksAman_(b.akun), null, teksAman_(n.uraian),
      b.debet || '', b.kredit || '', 'Aktif', sumber, link, teksAman_(n.catatan), teksAman_(n.pihak)];
  });
}

/** Baris sheet (Aktif, satu bukti) -> bentuk data form, untuk mode edit. */
function keForm_(sheet, rows) {
  const r0 = rows[0];
  if (sheet === 'REGISTER_BELI' || sheet === 'REGISTER_JUAL') {
    const j = sheet === 'REGISTER_JUAL', o = j ? 1 : 0; // REGISTER_JUAL punya kolom No_Faktur tambahan
    const f = { sheet: sheet, tanggal: r0[1], noBukti: String(r0[2]), pihak: String(r0[3 + o]), caraBayar: String(r0[13 + o + (j ? 2 : 0)]) };
    if (j) { f.noFaktur = String(r0[3]); f.noBukpot = String(r0[14]); f.tglBukpot = r0[15] || ''; }
    f.baris = rows.map(function (r) {
      return { kodeBarang: String(r[4 + o]), qty: r[7 + o], harga: r[8 + o], ppn: r[10 + o], pph22: r[11 + o] };
    });
    return f;
  }
  return { sheet: sheet, tanggal: r0[1], noBukti: String(r0[2]), uraian: String(r0[5]), catatan: String(r0[11] || ''),
    pihak: String(r0[12] || ''), baris: rows.map(function (r) { return { akun: String(r[3]), debet: r[6], kredit: r[7] }; }) };
}

/** Saran per pihak (huruf kecil) dari bukti Aktif terakhir di sheet yang sama. */
function hitungSaran_(sheet, isi) {
  const L = LAYOUT[sheet], jurnal = L.lebar === 13;
  const kolPihak = jurnal ? 12 : (sheet === 'REGISTER_BELI' ? 3 : 4);
  const bukti = {}, urutan = [];
  isi.forEach(function (r) {
    const no = normBukti_(r[L.no]);
    if (!no || String(r[L.status]).trim().toLowerCase() === 'batal') return;
    if (!bukti[no]) { bukti[no] = { pihak: String(r[kolPihak] || '').trim(), noBukti: String(r[L.no]), rows: [] }; urutan.push(no); }
    bukti[no].rows.push(r);
  });
  const saran = {};
  urutan.forEach(function (no) {
    const b = bukti[no];
    if (!b.pihak) return;
    if (jurnal) {
      saran[b.pihak.toLowerCase()] = { pihak: b.pihak, noBukti: b.noBukti, baris: b.rows.map(function (r) {
        return { akun: String(r[3]), sisi: Number(r[6]) > 0 ? 'D' : 'K' }; }) };
    } else {
      const f = keForm_(sheet, b.rows);
      saran[b.pihak.toLowerCase()] = { pihak: b.pihak, noBukti: b.noBukti, caraBayar: f.caraBayar, kodeBarang: f.baris.map(function (x) { return x.kodeBarang; }) };
    }
  });
  return saran;
}

if (typeof module !== 'undefined') {
  module.exports = { teksAman_: teksAman_, segmen_: segmen_, validasiTransaksi_: validasiTransaksi_, bangunBaris_: bangunBaris_,
    keForm_: keForm_, hitungSaran_: hitungSaran_, buktiAktif_: buktiAktif_, barisAktif_: barisAktif_,
    siapkanBarang_: siapkanBarang_, barangDariIsi_: barangDariIsi_, buktiMirip_: buktiMirip_, totalBukti_: totalBukti_, normBukti_: normBukti_, LAYOUT: LAYOUT, CARA_BAYAR: CARA_BAYAR };
}
