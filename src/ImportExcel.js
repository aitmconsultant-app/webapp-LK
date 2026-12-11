/**
 * Tahap A - Import transaksi dari Excel (format baku, tanpa AI).
 * Tahap B - Format bebas: tab yang nama/judul kolomnya tidak dikenal dikirim (contoh 16 baris pertama saja) ke AI, yang
 * menjawab PETA kolomnya sekali per file. Semua baris lalu diubah dengan kode biasa (bukan AI) ke draft yang sama, jadi
 * file ribuan baris tetap 1-2 panggilan AI. Kode akun yang tidak ada di COA diberi saran AI (catatan kuning, tidak
 * mengikat; admin yang memilih Terapkan). Penyedia & kuota harian sama dengan OCR (Ocr.js).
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
// Tahap B: peran kolom yang boleh dijawab AI. Bentuk tab: jurnal (baris = satu akun, debet/kredit), tunggal (buku kas/bank
// satu sisi: akun lawan + penerimaan/pengeluaran), duaAkun (baris = akun debet + akun kredit + nilai), register (item barang).
var IMPORT_PERAN = ['tanggal', 'noBukti', 'uraian', 'pihak', 'catatan', 'akun', 'debet', 'kredit', 'akunLawan', 'namaAkun', 'akunKas',
  'masuk', 'keluar', 'akunDebet', 'akunKredit', 'nilai', 'kodeBarang', 'qty', 'harga', 'ppn', 'pph22', 'caraBayar', 'noFaktur', 'noBukpot', 'tglBukpot'];
var IMPORT_WAJIB = { // [peran wajib, salah satu dari]
  jurnal: [['tanggal', 'akun'], ['debet', 'kredit']],
  tunggal: [['tanggal', 'akunLawan'], ['masuk', 'keluar']],
  duaAkun: [['tanggal', 'akunDebet', 'akunKredit'], ['nilai', 'debet', 'kredit']],
  register: [['tanggal', 'kodeBarang', 'qty', 'harga'], []]
};
var IMPORT_AI_CONTOH = 16, IMPORT_AI_LEBAR = 26, IMPORT_AI_MAKS_KODE = 150;
var IMPORT_PROMPT_PETA = [
  'Anda membantu kantor konsultan pajak di Indonesia memindahkan pembukuan klien dari Excel ke aplikasi.',
  'Di bawah ini contoh baris awal beberapa tab Excel. Sel ditulis huruf_kolom=isi; baris diberi nomor asli.',
  'Untuk SETIAP tab tentukan:',
  '- jenis: KAS (kas harian/LKH), BANK (bank harian/LBH), JM (jurnal memorial/umum), REGISTER_BELI (pembelian per item barang),',
  '  REGISTER_JUAL (penjualan per item barang), atau ABAIKAN (laporan, rekap, neraca, laba rugi, profil: bukan daftar transaksi).',
  '- bentuk: "jurnal" = tiap baris satu akun dengan kolom debet dan kredit (satu bukti bisa beberapa baris);',
  '  "tunggal" = buku kas/bank satu sisi: tiap baris satu transaksi, ada akun lawan dan kolom penerimaan (masuk) / pengeluaran (keluar);',
  '  "duaAkun" = tiap baris memuat kode akun debet, kode akun kredit, dan satu nilai; "register" = tiap baris satu item barang.',
  '  Bila tab punya kode akun debet & kredit per baris sekaligus kolom penerimaan/pengeluaran, pilih "duaAkun".',
  '- barisJudul: nomor baris judul kolom (data dimulai sesudahnya; bila judul dua baris, pakai baris kedua).',
  '- kolom: huruf kolom untuk peran yang benar-benar ada, dari daftar: ' + IMPORT_PERAN.join(', ') + '.',
  '  akunLawan = kode akun lawan (bukan kas/bank); akunKas = kode akun kas/bank; namaAkun = nama perkiraan/akun (teks).',
  '  Kode akun harus kolom berisi KODE, bukan nama. Bila ada dua kolom kode (mis. "perk seharusnya" dan "perk lama"), pilih yang seharusnya.',
  '- akunKasTetap: kode akun kas/bank untuk bentuk "tunggal" bila tidak ada kolomnya tetapi terlihat di judul (kosongkan bila tidak tahu).',
  '- keterangan: satu kalimat pendek bahasa Indonesia tentang cara tab dibaca (mis. "Kas harian satu sisi; akun lawan kolom J").',
  'Jawab HANYA dengan JSON: {"tab":[{"nama":"...","jenis":"...","bentuk":"...","barisJudul":5,"kolom":{"tanggal":"F"},"akunKasTetap":"","keterangan":"..."}]}'
].join('\n');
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
  const hasil = kelompokkanImport_(tabs), coa = bacaCoa_(ss), tahun = tahunBuku_(ss);
  const ctx = konteksImport_(ss, Object.keys(LAYOUT).map(function (k) { return { sheet: k }; }));
  const ai = { tab: [], saranAkun: [], catatan: [] };
  if (hasil.perluAi.length) petaTabAi_(hasil, ctx, tahun, ai);
  hasil.drafts = periksaImport_(hasil.drafts, ctx);
  const asing = kodeAsingImport_(hasil.drafts, coa.set);
  if (asing.length) {
    const j = tanyaAiImport_(promptSaranAkun_(asing, coa.aktif));
    if (j.error) ai.catatan.push('Saran AI untuk kode akun yang tidak ada di COA tidak tersedia: ' + j.error);
    else ai.saranAkun = bacaSaranAkunAi_(j.json, asing, coa.aktif);
  }
  return { drafts: hasil.drafts, diabaikan: hasil.diabaikan, ai: ai, coa: coa.aktif, barang: bacaBarang_(ss), tahun: tahun };
}

/** Tab berformat bebas -> AI menjawab peta kolom sekali untuk semua tab -> baris diubah ke draft (hasil.drafts bertambah). */
function petaTabAi_(hasil, ctx, tahun, ai) {
  const j = tanyaAiImport_(IMPORT_PROMPT_PETA + '\n\n' + contohTabAi_(hasil.perluAi));
  if (j.error) {
    hasil.perluAi.forEach(function (t) { hasil.diabaikan.push(t.nama + ' (format tidak dikenal; pembacaan AI gagal: ' + j.error + ')'); });
    return;
  }
  const peta = bacaPetaAi_(j.json, hasil.perluAi.map(function (t) { return t.nama; }));
  const nomor = {};
  hasil.perluAi.forEach(function (t) {
    const p = peta[t.nama];
    if (p.abaikan) { hasil.diabaikan.push(t.nama + ' (' + p.abaikan + ')'); return; }
    if (!ctx[p.jenis]) { hasil.diabaikan.push(t.nama + ' (dibaca AI sebagai ' + LAYOUT[p.jenis].label + ', tetapi klien ini tidak punya tab itu)'); return; }
    const d = ubahTabAi_(t.nama, t.rows, p, { tahun: tahun, buktiAktif: ctx[p.jenis].buktiAktif, nomor: nomor });
    hasil.drafts = hasil.drafts.concat(d.drafts);
    ai.tab.push({ tab: t.nama, jenis: LAYOUT[p.jenis].label, keterangan: p.keterangan, bukti: d.drafts.length, dilewati: d.dilewati });
  });
}

/** Satu panggilan AI teks -> { json } atau { error }. Penyedia & kuota harian sama dengan OCR nota. */
function tanyaAiImport_(prompt) {
  const pilihan = pilihanOcr_();
  if (!pilihan.daftar.length) return { error: 'kunci API AI belum diisi (GEMINI_API_KEY di Script Properties)' };
  const maks = Number(configMaster_('MAKS_OCR_PER_HARI'));
  const hariIni = Utilities.formatDate(new Date(), OCR_ZONA, 'yyyy-MM-dd');
  if (!(maks > 0)) return { error: 'isi baris MAKS_OCR_PER_HARI di CONFIG MASTER_ADMIN' };
  if (pakaiOcr_(hariIni, 0) >= maks) return { error: 'batas pemakaian AI hari ini (' + maks + ') sudah tercapai' };
  const ai = jalankanOcr_(pilihan.daftar, 'text/plain', '', function (p) { return panggilAiTeks_(p, prompt); });
  if (!ai.dari) return { error: pesanOcrGagal_(ai.gagal) };
  pakaiOcr_(hariIni, 1);
  return { json: ai.mentah };
}

/** Panggilan AI teks saja (tanpa file), jawaban JSON. Bentuk permintaan sama dengan panggil*_ di Ocr.js. */
function panggilAiTeks_(p, prompt) {
  let res;
  if (p.jenis === 'gemini') {
    res = kirimAi_('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(p.model) + ':generateContent', {
      headers: { 'x-goog-api-key': p.key },
      payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } })
    }, p.jeda);
    if (res.getResponseCode() !== 200) throw new Error(pesanGagalGemini_(res.getResponseCode(), res.getContentText(), p.model));
    return bacaJawabanGemini_(res.getContentText());
  }
  if (p.jenis === 'claude') {
    res = kirimAi_(p.url, { headers: { 'x-api-key': p.key, 'anthropic-version': '2026-10-21' },
      payload: JSON.stringify({ model: p.model, max_tokens: 16000, messages: [{ role: 'user', content: prompt }] }) }, p.jeda);
    if (res.getResponseCode() !== 200) throw new Error(pesanGagalVendor_(p, res.getResponseCode(), res.getContentText()));
    return bacaJawabanClaude_(res.getContentText());
  }
  res = kirimAi_(p.url, { headers: { Authorization: 'Bearer ' + p.key },
    payload: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: prompt }] }) }, p.jeda);
  if (res.getResponseCode() !== 200) throw new Error(pesanGagalVendor_(p, res.getResponseCode(), res.getContentText()));
  return bacaJawabanOpenAi_(res.getContentText());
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
    return { nama: nama, isi: Utilities.base64Encode(file.getBlob().getBytes()), mime: file.getMimeType() }; // isi file, bukan link Drive: file milik pemilik, akun Google staf ditolak (403)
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
 * tabs = { NAMA_TAB: [[nilai]] } -> { drafts, diabaikan, perluAi }. Draft = bentuk data simpanTransaksi + asal (lokasi di file)
 * + error kelompok (mis. tanggal berbeda dalam satu bukti). Baris tanpa No Bukti & Tanggal = lanjutan bukti di atasnya.
 * perluAi = tab berisi data yang nama tab atau judul kolomnya tidak sesuai format contoh (dibaca AI di Tahap B).
 */
function kelompokkanImport_(tabs) {
  const drafts = [], diabaikan = [], perluAi = [];
  Object.keys(tabs).forEach(function (namaTab) {
    const sheet = IMPORT_TAB[kunciKolom_(namaTab).toUpperCase()];
    const rows = tabs[namaTab] || [];
    if (['petunjuk', 'coa', 'barang'].indexOf(namaTab.toLowerCase()) !== -1) return;
    if (!rows.some(function (r) { return r.some(function (v) { return String(v == null ? '' : v).trim() !== ''; }); })) return;
    const p = sheet ? petaKolom_(rows) : null;
    if (!p || !lengkap_(p.peta, LAYOUT[sheet].lebar === 13 ? 'jurnal' : 'register')) { perluAi.push({ nama: namaTab, rows: rows }); return; }
    kelompokkanTab_(rows, p, sheet, '', drafts);
  });
  return { drafts: drafts, diabaikan: diabaikan, perluAi: perluAi };
}

/** Peran wajib bentuk tab sudah ada di peta kolom? */
function lengkap_(peta, bentuk) {
  const w = IMPORT_WAJIB[bentuk];
  return w[0].every(function (f) { return peta[f] !== undefined; }) && (!w[1].length || w[1].some(function (f) { return peta[f] !== undefined; }));
}

/** Baris satu tab (format per No. Bukti) -> draft ditambahkan ke drafts. label = nama tab di file untuk teks asal (kosong = label LAYOUT). */
function kelompokkanTab_(rows, p, sheet, label, drafts) {
  const jurnal = LAYOUT[sheet].lebar === 13, per = {}, baru = [];
  let aktif = null;
  for (let r = p.baris + 1; r < rows.length; r++) {
    const sel = function (f) { return p.peta[f] === undefined ? '' : rows[r][p.peta[f]]; };
    const teks = function (f) { return String(sel(f) == null ? '' : sel(f)).trim(); };
    if (!rows[r].some(function (v) { return String(v == null ? '' : v).trim() !== ''; })) continue;
    const no = teks('noBukti'), tgl = tanggalImport_(sel('tanggal'));
    if (no) aktif = per[normBukti_(no)] || null;
    if (no && !aktif) {
      aktif = per[normBukti_(no)] = { sheet: sheet, noBukti: no, tanggal: tgl, baris: [], asal: [], error: '' };
      baru.push(aktif);
    } else if (!no && (!aktif || (tgl && tgl !== aktif.tanggal))) {
      baru.push({ sheet: sheet, noBukti: '', tanggal: tgl, baris: [], asal: [r + 1], error: 'No. bukti kosong.' });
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
  baru.forEach(function (d) { d.asal = namaAsal_(d.sheet, d.asal, label); drafts.push(d); });
}

/** [5,6,7,9] -> 'KAS baris 5-7, 9' */
function namaAsal_(sheet, nomor, label) {
  const out = [];
  nomor.forEach(function (n) {
    const akhir = out[out.length - 1];
    if (akhir && akhir[1] === n - 1) akhir[1] = n; else out.push([n, n]);
  });
  return (label || LAYOUT[sheet].label) + ' baris ' + out.map(function (x) { return x[0] === x[1] ? x[0] : x[0] + '-' + x[1]; }).join(', ');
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
    } catch (e) { d.error = e.message + (/tidak ada di COA/.test(e.message) ? ' Tambahkan akunnya di menu Master COA / Daftar COA, bagian Tambah akun ke COA klien.' : ''); }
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

// ---------------------------------------------------------------- logika murni Tahap B (AI)

/** 'A' -> 0, 'AB' -> 27; selain huruf kolom -> -1. */
function indeksKolom_(huruf) {
  const s = String(huruf || '').trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(s)) return -1;
  return s.split('').reduce(function (n, c) { return n * 26 + c.charCodeAt(0) - 64; }, 0) - 1;
}
function hurufKolom_(i) { return (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26); }

/** Contoh untuk AI: nama tab + IMPORT_AI_CONTOH baris berisi pertama (sel kosong dibuang, isi dipotong 40 huruf). */
function contohTabAi_(perluAi) {
  return perluAi.map(function (t) {
    const baris = [];
    for (let r = 0; r < t.rows.length && baris.length < IMPORT_AI_CONTOH; r++) {
      const sel = [];
      t.rows[r].slice(0, IMPORT_AI_LEBAR).forEach(function (v, c) {
        const x = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
        if (x) sel.push(hurufKolom_(c) + '=' + x.slice(0, 40));
      });
      if (sel.length) baris.push('baris ' + (r + 1) + ': ' + sel.join(' | '));
    }
    return '=== TAB "' + t.nama + '" (' + t.rows.length + ' baris) ===\n' + baris.join('\n');
  }).join('\n\n');
}

/**
 * Jawaban AI -> { NAMA_TAB: peta }. Jawaban AI tidak dipercaya begitu saja: jenis/bentuk/huruf kolom dicek, peran wajib
 * harus ada. peta = { jenis, bentuk, baris (indeks judul), peta: {peran: indeks}, akunKasTetap, keterangan } atau { abaikan: alasan }.
 */
function bacaPetaAi_(json, namaTabs) {
  const out = {}, daftar = (json && Array.isArray(json.tab)) ? json.tab : [];
  namaTabs.forEach(function (nama) {
    const t = daftar.filter(function (x) { return x && String(x.nama).trim() === nama; })[0];
    if (!t) { out[nama] = { abaikan: 'format tidak dikenal dan tidak terbaca AI' }; return; }
    const jenis = String(t.jenis || '').toUpperCase();
    if (jenis === 'ABAIKAN') { out[nama] = { abaikan: 'menurut AI bukan daftar transaksi' }; return; }
    if (!LAYOUT[jenis]) { out[nama] = { abaikan: 'jenis dari AI tidak dikenal: ' + jenis }; return; }
    const reg = LAYOUT[jenis].lebar !== 13, bentuk = reg ? 'register' : String(t.bentuk || '');
    if (!reg && ['jurnal', 'tunggal', 'duaAkun'].indexOf(bentuk) === -1) { out[nama] = { abaikan: 'bentuk dari AI tidak dikenal: ' + bentuk }; return; }
    const peta = {};
    Object.keys(t.kolom || {}).forEach(function (k) {
      const i = indeksKolom_(t.kolom[k]);
      if (IMPORT_PERAN.indexOf(k) !== -1 && i >= 0) peta[k] = i;
    });
    const akunKasTetap = String(t.akunKasTetap || '').trim().split(/\s/)[0];
    if (bentuk === 'tunggal' && peta.akunKas === undefined && !akunKasTetap) { out[nama] = { abaikan: 'AI tidak menemukan akun kas/bank' }; return; }
    if (!lengkap_(peta, bentuk)) {
      const w = IMPORT_WAJIB[bentuk];
      out[nama] = { abaikan: 'AI tidak menemukan kolom ' + w[0].concat(w[1].length ? [w[1].join('/')] : [])
        .filter(function (f) { return f.indexOf('/') !== -1 ? !w[1].some(function (x) { return peta[x] !== undefined; }) : peta[f] === undefined; }).join(', ') };
      return;
    }
    const bj = Math.floor(Number(t.barisJudul));
    out[nama] = { jenis: jenis, bentuk: bentuk, baris: bj >= 1 ? bj - 1 : 0, peta: peta, akunKasTetap: akunKasTetap,
      keterangan: String(t.keterangan || '').slice(0, 200) };
  });
  return out;
}

/**
 * Baris tab berformat bebas -> { drafts, dilewati }. Bentuk jurnal/register memakai kelompokkanTab_. Bentuk tunggal/duaAkun:
 * tiap baris jadi jurnal dua sisi; baris berurutan dengan No. Bukti sama digabung; tanpa No. Bukti diberi nomor otomatis
 * LABEL-TAHUN-0001 (lanjut dari nomor otomatis terbesar yang sudah ada). Tanggal kosong = tanggal baris sebelumnya.
 * Baris saldo/jumlah/total dan baris tanpa nilai dilewati. ctx = { tahun, buktiAktif, nomor (dipakai bersama antar-tab) }.
 */
function ubahTabAi_(namaTab, rows, p, ctx) {
  const drafts = [];
  if (p.bentuk === 'jurnal' || p.bentuk === 'register') {
    kelompokkanTab_(rows, p, p.jenis, namaTab, drafts);
    drafts.forEach(function (d) { d.ai = true; });
    return { drafts: drafts, dilewati: 0 };
  }
  const awalan = LAYOUT[p.jenis].label.toUpperCase().replace(/\s+/g, '') + '-' + ctx.tahun + '-';
  if (ctx.nomor[awalan] === undefined) {
    ctx.nomor[awalan] = 0;
    Object.keys(ctx.buktiAktif || {}).forEach(function (k) {
      const m = k.indexOf(awalan) === 0 && /^\d+$/.test(k.slice(awalan.length)) ? Number(k.slice(awalan.length)) : 0;
      if (m > ctx.nomor[awalan]) ctx.nomor[awalan] = m;
    });
  }
  const kode = function (v) { return String(v == null ? '' : v).trim().split(/\s/)[0]; };
  let tglAkhir = '', aktif = null, dilewati = 0;
  for (let r = p.baris + 1; r < rows.length; r++) {
    const row = rows[r];
    const sel = function (f) { return p.peta[f] === undefined ? '' : row[p.peta[f]]; };
    const teks = function (f) { return String(sel(f) == null ? '' : sel(f)).trim(); };
    const angka = function (f) { const n = angkaImport_(sel(f)); return typeof n === 'number' ? n : 0; };
    if (!row.some(function (v) { return String(v == null ? '' : v).trim() !== ''; })) continue;
    const tgl = tanggalImport_(sel('tanggal')) || tglAkhir;
    let pasang;
    if (p.bentuk === 'tunggal') {
      const kas = kode(sel('akunKas')) || p.akunKasTetap, lawan = kode(sel('akunLawan')), m = angka('masuk'), k = angka('keluar');
      pasang = [];
      if (m) pasang.push([kas, lawan, m]);
      if (k) pasang.push([lawan, kas, k]);
    } else {
      const n = angka('nilai') || angka('debet') || angka('kredit');
      pasang = n ? [[kode(sel('akunDebet')), kode(sel('akunKredit')), n]] : [];
    }
    if (!pasang.length || /^(saldo|jumlah|total|sub ?total)/i.test(teks('uraian')) || !tgl) { dilewati++; continue; }
    tglAkhir = tgl;
    const no = teks('noBukti');
    if (!(no && aktif && normBukti_(aktif.noBukti) === normBukti_(no))) {
      aktif = { sheet: p.jenis, noBukti: no || awalan + ('000' + (++ctx.nomor[awalan])).slice(-4), tanggal: tgl, baris: [], asal: [], error: '', ai: true };
      ['uraian', 'pihak', 'catatan'].forEach(function (f) { if (teks(f)) aktif[f] = teks(f); });
      if (teks('namaAkun')) aktif.contoh = (teks('uraian') + ' / ' + teks('namaAkun')).replace(/^ \/ /, '');
      drafts.push(aktif);
    }
    if (tgl !== aktif.tanggal) aktif.error = aktif.error || 'Tanggal berbeda dalam satu bukti (' + aktif.tanggal + ' dan ' + tgl + ').';
    aktif.asal.push(r + 1);
    pasang.forEach(function (x) { tambahGaris_(aktif.baris, x[0], 'debet', x[2]); tambahGaris_(aktif.baris, x[1], 'kredit', x[2]); });
  }
  drafts.forEach(function (d) { d.asal = namaAsal_(d.sheet, d.asal, namaTab); });
  return { drafts: drafts, dilewati: dilewati };
}

/** Gabungkan nilai ke baris akun & sisi yang sama (Kas dikredit tiga kali -> satu baris). */
function tambahGaris_(baris, akun, sisi, nilai) {
  const ada = baris.filter(function (b) { return b.akun === akun && b[sisi] !== ''; })[0];
  if (ada) { ada[sisi] = Math.round((ada[sisi] + nilai) * 100) / 100; return; }
  const b = { akun: akun, debet: '', kredit: '' };
  b[sisi] = nilai;
  baris.push(b);
}

/** Kode akun di draft jurnal yang tidak ada di COA -> [{ kode, jumlah (bukti), contoh: [teks] }], terbanyak dulu. */
function kodeAsingImport_(drafts, akunSet) {
  const per = {};
  drafts.forEach(function (d) {
    if (!LAYOUT[d.sheet] || LAYOUT[d.sheet].lebar !== 13) return;
    const dilihat = {};
    (d.baris || []).forEach(function (b) {
      const k = String(b.akun || '').trim();
      if (!k || akunSet[k] || dilihat[k]) return;
      dilihat[k] = true;
      const x = per[k] = per[k] || { kode: k, jumlah: 0, contoh: [] };
      x.jumlah++;
      const c = d.contoh || d.uraian || '';
      if (c && x.contoh.length < 3 && x.contoh.indexOf(c) === -1) x.contoh.push(c);
    });
  });
  return Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return b.jumlah - a.jumlah; }).slice(0, IMPORT_AI_MAKS_KODE);
}

function promptSaranAkun_(asing, coa) {
  return ['Kode akun berikut berasal dari pembukuan lama klien dan TIDAK ada di daftar COA klien.',
    'Untuk tiap kode, pilih SATU kode dari daftar COA yang paling sesuai berdasarkan contoh uraian/nama perkiraannya.',
    'Bila tidak yakin, isi "ke" dengan string kosong. Jangan mengarang kode di luar daftar COA.',
    'Jawab HANYA dengan JSON: {"saran":[{"dari":"7701","ke":"6105","alasan":"kalimat pendek"}]}',
    '', 'DAFTAR COA (kode | nama):', coa.map(function (a) { return a.kode + ' | ' + a.nama; }).join('\n'),
    '', 'KODE YANG PERLU DIPETAKAN (kode | jumlah bukti | contoh):',
    asing.map(function (x) { return x.kode + ' | ' + x.jumlah + ' | ' + x.contoh.join('; '); }).join('\n')].join('\n');
}

/** Jawaban AI -> [{ dari, ke, nama, jumlah, contoh, alasan }]; hanya kode tujuan yang benar-benar ada di COA aktif. */
function bacaSaranAkunAi_(json, asing, coa) {
  const nama = {}, per = {};
  coa.forEach(function (a) { nama[a.kode] = a.nama; });
  asing.forEach(function (x) { per[x.kode] = x; });
  const out = [], sudah = {};
  ((json && json.saran) || []).forEach(function (s) {
    const dari = String((s || {}).dari || '').trim(), ke = String((s || {}).ke || '').trim().split(/\s/)[0];
    if (!per[dari] || !nama[ke] || sudah[dari]) return;
    sudah[dari] = true;
    out.push({ dari: dari, ke: ke, nama: nama[ke], jumlah: per[dari].jumlah, contoh: per[dari].contoh[0] || '', alasan: String(s.alasan || '').slice(0, 160) });
  });
  return out.sort(function (a, b) { return b.jumlah - a.jumlah; });
}

if (typeof module !== 'undefined') {
  module.exports = { petaKolom_: petaKolom_, angkaImport_: angkaImport_, tanggalImport_: tanggalImport_, caraBayarImport_: caraBayarImport_,
    kelompokkanImport_: kelompokkanImport_, periksaImport_: periksaImport_, namaAsal_: namaAsal_, saranImport_: saranImport_,
    indeksKolom_: indeksKolom_, hurufKolom_: hurufKolom_, contohTabAi_: contohTabAi_, bacaPetaAi_: bacaPetaAi_, ubahTabAi_: ubahTabAi_,
    kodeAsingImport_: kodeAsingImport_, bacaSaranAkunAi_: bacaSaranAkunAi_, lengkap_: lengkap_ };
}
