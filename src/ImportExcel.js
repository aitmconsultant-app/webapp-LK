/**
 * Tahap A - Import transaksi dari Excel (format baku, tanpa AI).
 * Alur: unggah .xlsx -> dikonversi sementara ke Google Sheet & dibaca -> baris dikelompokkan per No. Bukti -> dicek
 * dengan validasiTransaksi_ yang sama dengan input manual (hasilnya jadi catatan merah) -> tabel review di WebApp. Admin
 * mencentang OK per bukti; hanya bukti ber-OK yang ditulis saat admin klik Simpan; simpanImport() memvalidasi ulang semuanya di server (batas kepercayaan).
 * Fungsi berakhiran _ di bagian "logika murni" diuji di tests/importExcel.test.js.
 */
var IMPORT_MAKS_BYTE = 10 * 1024 * 1024;
var IMPORT_MAKS_SIMPAN = 100; // bukti per panggilan simpanImport (WebApp mengirim bergelombang; batas waktu Apps Script 6 menit)
var IMPORT_TAB = { KAS: 'KAS', BANK: 'BANK', JM: 'JM', JURNALMEMORIAL: 'JM', REGISTERBELI: 'REGISTER_BELI', PEMBELIAN: 'REGISTER_BELI',
  REGISTERJUAL: 'REGISTER_JUAL', PENJUALAN: 'REGISTER_JUAL' };
// Judul kolom yang dikenali (huruf kecil, tanpa spasi/tanda baca). Urutan kolom di file bebas.
var IMPORT_KOLOM = {
  tanggal: ['tanggal', 'tgl', 'date'],
  noBukti: ['nobukti', 'bukti', 'noinvoice', 'invoice', 'novoucher', 'voucher'],
  uraian: ['uraian', 'keterangan', 'deskripsi', 'remarks', 'remark'],
  akun: ['akun', 'akuncoa', 'kodeakun', 'coa', 'noakun'],
  debet: ['debet', 'debit'],
  kredit: ['kredit', 'credit'],
  catatan: ['catatan', 'note', 'notes'],
  pihak: ['pihak', 'supplier', 'customer', 'pelanggan', 'pemasok', 'vendor'],
  kodeBarang: ['kodebarang', 'barang'],
  qty: ['qty', 'kuantitas', 'banyak'],
  harga: ['harga', 'hargasatuan'],
  ppn: ['ppn'],
  pph22: ['pph22'],
  caraBayar: ['carabayar', 'pembayaran'],
  noFaktur: ['nofaktur', 'nofakturpajak', 'fakturpajak'],
  noBukpot: ['nobukpot', 'bukpot', 'nobukpotpph22'],
  tglBukpot: ['tglbukpot', 'tanggalbukpot']
};
// Judul kolom di format contoh (sekaligus urutan kolomnya).
var IMPORT_FORMAT = {
  jurnal: ['Tanggal', 'No Bukti', 'Uraian', 'Akun', 'Debet', 'Kredit', 'Catatan', 'Pihak'],
  REGISTER_BELI: ['Tanggal', 'No Bukti', 'Supplier', 'Kode Barang', 'Qty', 'Harga', 'PPN', 'PPh 22', 'Cara Bayar'],
  REGISTER_JUAL: ['Tanggal', 'No Invoice', 'No Faktur', 'Customer', 'Kode Barang', 'Qty', 'Harga', 'PPN', 'PPh 22', 'Cara Bayar', 'No Bukpot', 'Tgl Bukpot']
};
var IMPORT_KEPALA = ['tanggal', 'noBukti', 'uraian', 'catatan', 'pihak', 'caraBayar', 'noFaktur', 'noBukpot', 'tglBukpot'];

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

/** file = { nama, base64 } (.xlsx). Mengembalikan draft per bukti + daftar COA/barang untuk tabel review. Tidak menulis apa pun. */
function bacaImport(sesi, idKlien, file) {
  wajibAkses(sesi, idKlien);
  file = file || {};
  if (!/\.xlsx$/i.test(String(file.nama || ''))) throw new Error('Hanya file Excel .xlsx yang diterima.');
  const bytes = Utilities.base64Decode(String(file.base64 || ''));
  if (!bytes.length) throw new Error('File kosong. Pilih ulang file Excel.');
  if (bytes.length > IMPORT_MAKS_BYTE) throw new Error('Ukuran file melebihi 10 MB. Pecah menjadi beberapa file.');
  const r = klienRow_(idKlien), ss = bukaKlien_(idKlien), tz = ss.getSpreadsheetTimeZone();
  const tabs = bacaXlsx_(bytes, String(r[6]), tz);
  const hasil = kelompokkanImport_(tabs);
  hasil.drafts = periksaImport_(hasil.drafts, konteksImport_(ss, hasil.drafts));
  return { drafts: hasil.drafts, diabaikan: hasil.diabaikan, coa: bacaCoa_(ss).aktif, barang: bacaBarang_(ss), tahun: tahunBuku_(ss) };
}

/**
 * Simpan satu gelombang draft (maks. IMPORT_MAKS_SIMPAN). Tiap bukti divalidasi ulang; yang gagal dilewati dan
 * dikembalikan pesannya, yang lolos ditulis sekaligus per tab. Kembalian: [{ ok } | { error }] sejajar dengan drafts.
 */
function simpanImport(sesi, idKlien, drafts, namaFile) {
  const email = wajibAkses(sesi, idKlien);
  if (!Array.isArray(drafts) || !drafts.length || drafts.length > IMPORT_MAKS_SIMPAN) throw new Error('Kirim 1-' + IMPORT_MAKS_SIMPAN + ' bukti per gelombang.');
  const ss = bukaKlien_(idKlien), tz = ss.getSpreadsheetTimeZone();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada penyimpanan lain. Tunggu sebentar lalu coba lagi.');
  try {
    const ctx = konteksImport_(ss, drafts), cfg = bacaConfig_(ss), hasil = drafts.map(function () { return null; });
    const tgl = function (s) { return s ? Utilities.parseDate(s, tz, 'yyyy-MM-dd') : ''; };
    const idDasar = 'IM-' + new Date().getTime();
    const perTab = {};
    drafts.forEach(function (d, i) {
      const sheet = String((d || {}).sheet || '');
      try {
        const c = ctx[sheet];
        if (!c) throw new Error('Klien ini tidak memiliki tab ' + ((LAYOUT[sheet] || {}).label || sheet) + '.');
        const norm = validasiTransaksi_(d, c);
        wajibTerbuka_(cfg, [bulanDari_(norm.tanggal, c.tahun)]);
        c.buktiAktif[normBukti_(norm.noBukti)] = true; // bukti sama di gelombang yang sama ikut tertolak
        norm.sumber = 'IMPORT';
        (perTab[sheet] = perTab[sheet] || []).push({ i: i, no: norm.noBukti, rows: bangunBaris_(norm, idDasar + '-' + i, tgl) });
      } catch (e) { hasil[i] = { error: e.message }; }
    });
    Object.keys(perTab).forEach(function (sheet) {
      const sh = ss.getSheetByName(sheet), daftar = perTab[sheet];
      const rows = [].concat.apply([], daftar.map(function (x) { return x.rows; }));
      const awal = bacaIsi_(sh).length + 2;
      if (awal + rows.length - 1 > INPUT_MAX_ROW) {
        daftar.forEach(function (x) { hasil[x.i] = { error: 'Tab ' + LAYOUT[sheet].label + ' penuh (rumus template hanya sampai baris ' + INPUT_MAX_ROW + ').' }; });
        return;
      }
      if (LAYOUT[sheet].lebar === 13) pastikanKolomPihak_(sh);
      tulisBaris_(sh, awal, rows, LAYOUT[sheet].rumus);
      catatLog_(ss, email, 'import excel', sheet, awal + '-' + (awal + rows.length - 1), '',
        daftar.length + ' bukti: ' + daftar.map(function (x) { return x.no; }).join(', '), String(namaFile || ''));
      daftar.forEach(function (x) { hasil[x.i] = { ok: true }; });
    });
    SpreadsheetApp.flush();
    return hasil;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Buat file format contoh (.xlsx) + daftar COA/barang + petunjuk; simpan di folder klien.
 * jenis = 'SEMUA' (semua tab input yang dimiliki klien) atau satu kunci LAYOUT (KAS, BANK, JM, REGISTER_BELI, REGISTER_JUAL).
 */
function formatImport(sesi, idKlien, jenis) {
  wajibAkses(sesi, idKlien);
  jenis = String(jenis || 'SEMUA');
  if (jenis !== 'SEMUA' && !LAYOUT[jenis]) throw new Error('Jenis format tidak dikenal.');
  const r = klienRow_(idKlien), ss = bukaKlien_(idKlien), folder = DriveApp.getFolderById(String(r[6]));
  const tabs = Object.keys(LAYOUT).filter(function (k) { return (jenis === 'SEMUA' || k === jenis) && ss.getSheetByName(k); });
  if (!tabs.length) throw new Error('Klien ini tidak memiliki tab ' + LAYOUT[jenis].label + ' (register hanya ada di modul Dagang dan Manufaktur).');
  const adaJurnal = tabs.some(function (k) { return LAYOUT[k].lebar === 13; }), adaRegister = tabs.some(function (k) { return LAYOUT[k].lebar !== 13; });
  const data = { tahun: tahunBuku_(ss), coa: adaJurnal ? bacaCoa_(ss).aktif : [], barang: adaRegister ? bacaBarang_(ss) : [] };
  const nama = 'Format_Import_' + String(r[1]).replace(/[^A-Za-z0-9]+/g, '-') + '_' + jenis + '.xlsx';
  const temp = SpreadsheetApp.create('_TEMP_' + nama);
  const tempFile = DriveApp.getFileById(temp.getId());
  try {
    const petunjuk = temp.getSheets()[0].setName('PETUNJUK');
    petunjuk.getRange(1, 1, 9, 1).setValues([
      ['Petunjuk import transaksi ' + r[1] + ' (tahun buku ' + data.tahun + ')'],
      ['1. Isi tab ' + tabs.join(' / ') + '. Baris judul (baris 1) dan nama tab jangan diubah; tab yang tidak dipakai boleh dikosongkan.'],
      ['2. Satu bukti boleh beberapa baris: tulis No Bukti yang sama, atau kosongkan No Bukti & Tanggal di baris lanjutan.'],
      ['3. Jurnal (KAS/BANK/JM): tiap baris satu akun, isi Debet ATAU Kredit. Total Debet harus sama dengan total Kredit per bukti.'],
      ['4. Akun diisi kode COA (lihat tab COA). Kode Barang diisi kode dari tab BARANG.'],
      ['5. Tanggal format tanggal Excel atau dd/mm/yyyy, di dalam tahun buku ' + data.tahun + '. Angka tanpa "Rp".'],
      ['6. Cara Bayar: Kas, Bank, atau Kredit.'],
      ['7. Setelah diunggah, semua bukti tampil di tabel review dan BELUM tersimpan sampai admin klik Simpan.'],
      ['8. No Bukti yang sudah ada di WebApp akan ditolak (mencegah import dobel).']
    ]);
    petunjuk.setColumnWidth(1, 900);
    tabs.forEach(function (k) {
      const h = IMPORT_FORMAT[LAYOUT[k].lebar === 13 ? 'jurnal' : k];
      temp.insertSheet(k).getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#D9E2F3');
    });
    const daftar = function (judul, isi) {
      if (!isi.length) return;
      temp.insertSheet(judul).getRange(1, 1, isi.length + 1, 2).setValues([['Kode', 'Nama']].concat(isi));
    };
    daftar('COA', data.coa.map(function (a) { return [a.kode, a.nama]; }));
    daftar('BARANG', data.barang.map(function (b) { return [b.kode, b.nama]; }));
    SpreadsheetApp.flush();
    const res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + temp.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('Gagal membuat format contoh (kode ' + res.getResponseCode() + '). Coba lagi.');
    const lama = folder.getFilesByName(nama);
    while (lama.hasNext()) lama.next().setTrashed(true);
    const file = folder.createFile(res.getBlob().setName(nama));
    return { nama: nama, unduh: 'https://drive.google.com/uc?export=download&id=' + file.getId() };
  } finally {
    tempFile.setTrashed(true);
  }
}

// ---------------------------------------------------------------- akses spreadsheet

/** xlsx -> { NAMA_TAB: [[nilai]] } lewat konversi sementara ke Google Sheet; tanggal jadi 'yyyy-MM-dd'. File sementara dibuang. */
function bacaXlsx_(bytes, folderId, tz) {
  const folder = DriveApp.getFolderById(folderId);
  const asli = folder.createFile(Utilities.newBlob(bytes, MimeType.MICROSOFT_EXCEL, '_IMPORT_TEMP_.xlsx'));
  let salinanId = '';
  try {
    const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + asli.getId() + '/copy?fields=id', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: JSON.stringify({ name: '_IMPORT_TEMP_', mimeType: MimeType.GOOGLE_SHEETS, parents: [folderId] })
    });
    if (res.getResponseCode() !== 200) throw new Error('File Excel tidak bisa dibaca. Pastikan file .xlsx tidak rusak dan tidak berpassword.');
    salinanId = JSON.parse(res.getContentText()).id;
    const out = {};
    SpreadsheetApp.openById(salinanId).getSheets().forEach(function (sh) {
      out[sh.getName()] = sh.getDataRange().getValues().map(function (row) {
        return row.map(function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v; });
      });
    });
    return out;
  } finally {
    asli.setTrashed(true);
    if (salinanId) DriveApp.getFileById(salinanId).setTrashed(true);
  }
}

/** Konteks validasi per tab yang dipakai draft: { SHEET: { tahun, akunAktif, barangAktif, buktiAktif } }. */
function konteksImport_(ss, drafts) {
  const tahun = tahunBuku_(ss), akun = bacaCoa_(ss).set, barang = setDari_(bacaBarang_(ss)), out = {};
  drafts.forEach(function (d) {
    const sheet = String((d || {}).sheet || '');
    if (out[sheet] || !LAYOUT[sheet]) return;
    const sh = ss.getSheetByName(sheet);
    if (!sh) return;
    const isi = bacaIsi_(sh);
    out[sheet] = { tahun: tahun, akunAktif: akun, barangAktif: barang, buktiAktif: buktiAktif_(isi, sheet, ''), saran: hitungSaran_(sheet, isi) };
  });
  return out;
}

// ---------------------------------------------------------------- logika murni

function kunciKolom_(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }

/** Judul kolom -> nama field; baris judul = baris pertama (dari 10 teratas) yang punya Tanggal dan minimal 2 judul dikenal. */
function petaKolom_(rows) {
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const peta = {};
    rows[r].forEach(function (v, c) {
      const k = kunciKolom_(v);
      Object.keys(IMPORT_KOLOM).forEach(function (f) { if (peta[f] === undefined && IMPORT_KOLOM[f].indexOf(k) !== -1) peta[f] = c; });
    });
    if (peta.tanggal !== undefined && Object.keys(peta).length >= 2) return { baris: r, peta: peta };
  }
  return null;
}

/** Angka dari sel: number apa adanya; teks "Rp 1.500.000,50" / "1,500,000.50" / "(500)" diubah; kosong -> ''. */
function angkaImport_(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/rp|\s/gi, '');
  if (s === '' || s === '-') return '';
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()]/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return isFinite(n) ? (neg ? -n : n) : String(v).trim(); // teks bukan angka dibiarkan: validasi memberi pesan yang jelas
}

/** Tanggal dari sel: 'yyyy-MM-dd' (hasil konversi) atau teks d/m/yyyy, d-m-yyyy. Selain itu dikembalikan apa adanya. */
function tanggalImport_(v) {
  const s = String(v == null ? '' : v).trim();
  const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : s;
}

function caraBayarImport_(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  const alias = { tunai: 'Kas', cash: 'Kas', transfer: 'Bank', tf: 'Bank', giro: 'Bank', kredit: 'Kredit', tempo: 'Kredit', hutang: 'Kredit', piutang: 'Kredit' };
  return CARA_BAYAR.filter(function (c) { return c.toLowerCase() === s; })[0] || alias[s] || String(v == null ? '' : v).trim();
}

/**
 * tabs = { NAMA_TAB: [[nilai]] } -> { drafts, diabaikan }. Draft = bentuk data simpanTransaksi + asal (lokasi di file)
 * + error kelompok (mis. tanggal berbeda dalam satu bukti). Baris tanpa No Bukti & Tanggal = lanjutan bukti di atasnya.
 */
function kelompokkanImport_(tabs) {
  const drafts = [], diabaikan = [];
  Object.keys(tabs).forEach(function (namaTab) {
    const sheet = IMPORT_TAB[kunciKolom_(namaTab).toUpperCase()];
    const rows = tabs[namaTab] || [];
    if (!sheet) { if (['petunjuk', 'coa', 'barang'].indexOf(namaTab.toLowerCase()) === -1) diabaikan.push(namaTab + ' (nama tab tidak dikenal)'); return; }
    const p = petaKolom_(rows);
    if (!p) { if (rows.some(function (r) { return r.some(function (v) { return String(v).trim() !== ''; }); })) diabaikan.push(namaTab + ' (baris judul kolom tidak ditemukan)'); return; }
    const jurnal = LAYOUT[sheet].lebar === 13, per = {};
    let aktif = null;
    for (let r = p.baris + 1; r < rows.length; r++) {
      const sel = function (f) { return p.peta[f] === undefined ? '' : rows[r][p.peta[f]]; };
      const teks = function (f) { return String(sel(f) == null ? '' : sel(f)).trim(); };
      if (!rows[r].some(function (v) { return String(v == null ? '' : v).trim() !== ''; })) continue;
      const no = teks('noBukti'), tgl = tanggalImport_(sel('tanggal'));
      if (no) aktif = per[normBukti_(no)] || null;
      if (no && !aktif) {
        aktif = per[normBukti_(no)] = { sheet: sheet, noBukti: no, tanggal: tgl, baris: [], asal: [], error: '' };
        drafts.push(aktif);
      } else if (!no && (!aktif || (tgl && tgl !== aktif.tanggal))) {
        drafts.push({ sheet: sheet, noBukti: '', tanggal: tgl, baris: [], asal: [r + 1], error: 'No. bukti kosong.' });
        aktif = null;
        continue;
      }
      if (tgl && aktif.tanggal && tgl !== aktif.tanggal) aktif.error = aktif.error || 'Tanggal berbeda dalam satu bukti (' + aktif.tanggal + ' dan ' + tgl + ').';
      if (tgl && !aktif.tanggal) aktif.tanggal = tgl;
      IMPORT_KEPALA.forEach(function (f) { if (f !== 'tanggal' && f !== 'noBukti' && !aktif[f] && teks(f)) aktif[f] = f === 'caraBayar' ? caraBayarImport_(sel(f)) : f === 'tglBukpot' ? tanggalImport_(sel(f)) : teks(f); });
      aktif.asal.push(r + 1);
      aktif.baris.push(jurnal ? { akun: teks('akun').split(/\s/)[0], debet: angkaImport_(sel('debet')), kredit: angkaImport_(sel('kredit')) }
        : { kodeBarang: teks('kodeBarang').split(/\s/)[0], qty: angkaImport_(sel('qty')), harga: angkaImport_(sel('harga')), ppn: angkaImport_(sel('ppn')), pph22: angkaImport_(sel('pph22')) });
    }
  });
  drafts.forEach(function (d) { d.asal = namaAsal_(d.sheet, d.asal); });
  return { drafts: drafts, diabaikan: diabaikan };
}

/** [5,6,7,9] -> 'KAS baris 5-7, 9' */
function namaAsal_(sheet, nomor) {
  const out = [];
  nomor.forEach(function (n) {
    const akhir = out[out.length - 1];
    if (akhir && akhir[1] === n - 1) akhir[1] = n; else out.push([n, n]);
  });
  return LAYOUT[sheet].label + ' baris ' + out.map(function (x) { return x[0] === x[1] ? x[0] : x[0] + '-' + x[1]; }).join(', ');
}

/**
 * Isi d.error tiap draft ('' = siap simpan). ctx = { SHEET: konteks validasiTransaksi_ }. No. bukti yang muncul dua kali
 * di file: kemunculan kedua dst. ditolak. Error kelompok dari kelompokkanImport_ yang bukan hasil cek dipertahankan.
 */
function periksaImport_(drafts, ctx) {
  const dipakai = {};
  return drafts.map(function (d) {
    d = Object.assign({}, d);
    const kelompok = /^Tanggal berbeda/.test(d.error || '') ? d.error : '';
    const c = ctx[d.sheet], kunci = d.sheet + '|' + normBukti_(d.noBukti);
    try {
      if (kelompok) throw new Error(kelompok);
      if (!c) throw new Error('Klien ini tidak memiliki tab ' + ((LAYOUT[d.sheet] || {}).label || d.sheet) + '.');
      validasiTransaksi_(d, c);
      if (dipakai[kunci]) throw new Error('No. bukti "' + d.noBukti + '" muncul lebih dari sekali di file ini.');
      d.error = '';
    } catch (e) { d.error = e.message + (/tidak ada di COA/.test(e.message) ? ' Akun baru hanya bisa ditambahkan Super Admin di tab COA klien.' : ''); }
    if (d.noBukti) dipakai[kunci] = true;
    d.saran = saranImport_(d, c && c.saran);
    return d;
  });
}

/**
 * Saran (tidak mengikat) untuk bukti jurnal: akun yang dipakai bukti terakhir dengan pihak yang sama di tab yang sama.
 * null bila tidak ada riwayat atau akunnya sudah sama. Kembalian: { pihak, noBukti, akun: [{ kode, sisi 'D'|'K' }] }.
 */
function saranImport_(d, saranTab) {
  if (!saranTab || !d.pihak || LAYOUT[d.sheet].lebar !== 13) return null;
  const s = saranTab[String(d.pihak).trim().toLowerCase()];
  if (!s) return null;
  const kode = function (a) { return String(a || '').trim().split(/\s/)[0]; };
  const lama = s.baris.map(function (b) { return kode(b.akun); }).sort().join(','), kini = (d.baris || []).map(function (b) { return kode(b.akun); }).filter(String).sort().join(',');
  if (lama === kini) return null;
  return { pihak: s.pihak, noBukti: s.noBukti, akun: s.baris.map(function (b) { return { kode: kode(b.akun), sisi: b.sisi }; }) };
}

if (typeof module !== 'undefined') {
  module.exports = { petaKolom_: petaKolom_, angkaImport_: angkaImport_, tanggalImport_: tanggalImport_, caraBayarImport_: caraBayarImport_,
    kelompokkanImport_: kelompokkanImport_, periksaImport_: periksaImport_, namaAsal_: namaAsal_, saranImport_: saranImport_ };
}
