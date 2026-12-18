/**
 * Tahap 1.6 - Input dari foto/PDF nota (OCR dengan Gemini).
 * Alur: cek file -> cek kuota harian -> simpan file asli ke folder Nota klien -> Gemini (JSON terstruktur)
 * -> validasi -> draft form + saran akun. TIDAK ADA yang ditulis ke sheet transaksi: penyimpanan tetap lewat
 * simpanTransaksi() setelah admin klik "Simpan".
 * Butuh: baris MAKS_OCR_PER_HARI di sheet CONFIG MASTER_ADMIN, dan minimal satu kunci API di Script Properties.
 * Urutan percobaan (semua diatur di Script Properties, tanpa ubah kode):
 *   1. GEMINI_API_KEY + GEMINI_MODEL (boleh beberapa model dipisah koma; kosong = baris GEMINI_MODEL di CONFIG, lalu default)
 *   2. OCR_CADANGAN = nama vendor dipisah koma, mis. "claude,mistral". Tiap vendor: <NAMA>_API_KEY, <NAMA>_MODEL,
 *      <NAMA>_URL (hanya untuk vendor di luar OCR_VENDOR). Token kosong = vendor dilewati, bukan error.
 * Bila satu penyedia gagal (sibuk, kuota, token salah), langsung dicoba penyedia berikutnya.
 */
var GEMINI_MODEL_DEFAULT = 'gemini-3.8-flash'; // Flash stabil terbaru per Desember 2026
var OCR_VENDOR = { // jenis: format API. Vendor lain berformat OpenAI cukup diberi <NAMA>_URL.
  claude: { jenis: 'claude', url: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-5-5' },
  openai: { jenis: 'openai', url: 'https://api.openai.com/v1/chat/completions' },
  mistral: { jenis: 'openai', url: 'https://api.mistral.ai/v1/chat/completions' },
  openrouter: { jenis: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions' },
  groq: { jenis: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions' }
};
var OCR_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };
var OCR_MAKS_BYTE = 5 * 1024 * 1024;
var OCR_ZONA = 'Asia/Jakarta';

var OCR_SKEMA = (function () {
  const teks = { type: ['string', 'null'] }, angka = { type: ['number', 'null'] };
  const pihak = { type: 'object', properties: { nama: teks, npwp: teks }, required: ['nama', 'npwp'] };
  return {
    type: 'object',
    properties: {
      jenis_dokumen: { type: 'string', enum: ['faktur_pajak', 'invoice', 'nota', 'kwitansi', 'struk', 'rekening_koran', 'lainnya'] },
      tanggal: { type: ['string', 'null'], description: 'Tanggal dokumen, format YYYY-MM-DD' },
      nomor: teks,
      penjual: pihak,
      pembeli: pihak,
      items: { type: 'array', items: { type: 'object',
        properties: { nama: { type: 'string' }, qty: angka, harga_satuan: angka, jumlah: angka },
        required: ['nama', 'qty', 'harga_satuan', 'jumlah'] } },
      dpp: angka, ppn: angka, diskon: angka, total: angka,
      cara_bayar: { type: 'string', enum: ['tunai', 'transfer', 'tidak_diketahui'] }
    },
    required: ['jenis_dokumen', 'tanggal', 'nomor', 'penjual', 'pembeli', 'items', 'dpp', 'ppn', 'diskon', 'total', 'cara_bayar']
  };
})();

var OCR_PROMPT = [
  'Baca dokumen transaksi Indonesia ini (faktur pajak, invoice, nota, kwitansi, atau struk) dan isi skema JSON.',
  'Aturan:',
  '- Semua angka dalam rupiah sebagai number tanpa pemisah ribuan. Contoh: "Rp 1.500.000,50" -> 1500000.5.',
  '- tanggal dalam format YYYY-MM-DD.',
  '- Jika suatu data tidak terlihat jelas, isi null. Jangan menebak.',
  '- npwp: tulis persis seperti di dokumen.',
  '- items: setiap baris barang/jasa; jumlah = nilai baris seperti tertulis di dokumen.',
  '- diskon: total potongan harga di dokumen (null jika tidak ada).',
  '- cara_bayar: "tunai" jika ada tanda tunai/cash, "transfer" jika transfer/bank/giro/QRIS, selain itu "tidak_diketahui".',
  '- jenis_dokumen "rekening_koran" jika dokumen berupa rekening koran / mutasi rekening bank (daftar banyak mutasi dengan saldo berjalan).'
].join('\n');
// Vendor selain Gemini tidak semua mendukung skema JSON terstruktur, jadi skemanya ditulis di prompt.
var OCR_PROMPT_JSON = OCR_PROMPT + '\nJawab HANYA dengan satu objek JSON, tanpa teks lain, sesuai skema ini:\n' + JSON.stringify(OCR_SKEMA);

// ---------------------------------------------------------------- fungsi publik

/** file = { nama, mime, base64 }. Mengembalikan draft; bila Gemini gagal, tetap mengembalikan info file + pesan error. */
function ocrNota(sesi, idKlien, file) {
  const email = wajibAkses(sesi, idKlien);
  const fb = bacaFileNota_(file), bytes = fb.bytes, mime = fb.mime;

  const kuota = kuotaAi_(), pilihan = kuota.pilihan, maks = kuota.maks, hariIni = kuota.hariIni;

  const row = klienRow_(idKlien);
  const ss = bukaKlien_(idKlien);
  const ctx = dataKlien_(ss);
  ctx.npwpKlien = String(ss.getSheetByName('PROFIL').getRange('B4').getValue());
  ctx.namaKlien = String(ss.getSheetByName('PROFIL').getRange('B3').getValue());

  const infoFile = simpanFileNota_(row, bytes, mime, hariIni);
  catatLog_(ss, email, 'upload_nota', 'Nota', '', '', infoFile.nama + ' ' + infoFile.url, '');

  const ai = jalankanOcr_(pilihan.daftar, mime, Utilities.base64Encode(bytes), panggilPenyedia_);
  catatLog_(ss, email, 'ocr_nota', 'Nota', '', '', infoFile.nama + ': ' + ringkasOcr_(ai, pilihan.lewati), '');
  if (!ai.dari) return { file: infoFile, error: pesanOcrGagal_(ai.gagal), sisaKuota: maks - pakaiOcr_(hariIni, 0) };
  const sisa = maks - pakaiOcr_(hariIni, 1);
  const hasil = normOcr_(ai.mentah);
  const ragu = validasiOcr_(hasil, ctx);
  return { file: infoFile, hasil: hasil, ragu: ragu, draft: susunDraft_(hasil, ctx), sisaKuota: sisa };
}

/** file = { mime, base64 } dari browser -> { bytes, mime } yang sudah dicek (jenis, ukuran, isi). */
function bacaFileNota_(file) {
  file = file || {};
  let bytes;
  try { bytes = Utilities.base64Decode(String(file.base64 || '')); } catch (e) {
    throw new Error('File gagal dibaca. Coba pilih ulang file.');
  }
  cekFileNota_(String(file.mime || ''), bytes);
  return { bytes: bytes, mime: String(file.mime) };
}

/** Simpan file asli ke folder Nota klien (di dalam kunci supaya nomor urut tidak bentrok). */
function simpanFileNota_(row, bytes, mime, hariIni) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  let berkas;
  try {
    const folder = folderNota_(row);
    const ada = [];
    const it = folder.searchFiles('title contains "' + hariIni + '_"');
    while (it.hasNext()) ada.push(it.next().getName());
    berkas = folder.createFile(Utilities.newBlob(bytes, mime, namaFileNota_(hariIni, ada, OCR_MIME[mime])));
  } finally {
    lock.releaseLock();
  }
  return { id: berkas.getId(), nama: berkas.getName(), url: berkas.getUrl() };
}

/**
 * Jalankan dari editor setiap habis mengganti token/model: mengecek semua penyedia OCR (tanpa mengirim dokumen).
 * Hasil per penyedia: OK / GAGAL / DILEWATI / KOSONG (token belum diisi, tidak dipakai).
 */
function cekGemini() {
  wajibPemilik();
  const pilihan = pilihanOcr_();
  const baris = pilihan.kosong.map(function (x) { return 'KOSONG   ' + x; })
    .concat(pilihan.lewati.map(function (x) { return 'DILEWATI ' + x; }));
  pilihan.daftar.forEach(function (p) {
    try { cekPenyedia_(p); baris.push('OK       ' + labelPenyedia_(p)); } catch (e) { baris.push('GAGAL    ' + labelPenyedia_(p) + ': ' + e.message); }
  });
  Logger.log('Penyedia OCR (urutan dicoba dari atas):\n' + baris.join('\n'));
}

// ---------------------------------------------------------------- akses layanan

function pilihanOcr_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  return penyediaOcr_(props, String(props.GEMINI_MODEL || '').trim() ? '' : configMaster_('GEMINI_MODEL'));
}

/** Penyedia AI + sisa kuota harian (OCR nota & impor Excel berbagi kuota MAKS_OCR_PER_HARI). Melempar Error bila tidak bisa dipakai. */
function kuotaAi_() {
  const pilihan = pilihanOcr_();
  if (!pilihan.daftar.length) throw new Error('Kunci API AI belum diisi. Tambahkan GEMINI_API_KEY di Project Settings > Script Properties.');
  const maks = Number(configMaster_('MAKS_OCR_PER_HARI'));
  if (!(maks > 0)) throw new Error('Isi baris MAKS_OCR_PER_HARI (angka, misal 50) di sheet CONFIG MASTER_ADMIN terlebih dahulu.');
  const hariIni = Utilities.formatDate(new Date(), OCR_ZONA, 'yyyy-MM-dd');
  if (pakaiOcr_(hariIni, 0) >= maks) throw new Error('Batas pemakaian AI hari ini (' + maks + ') sudah tercapai. Silakan input manual, atau coba lagi besok.');
  return { pilihan: pilihan, maks: maks, hariIni: hariIni };
}

function configMaster_(kunci) {
  const id = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!id) throw new Error('Sistem belum disiapkan. Jalankan setupAwal() terlebih dahulu.');
  const r = SpreadsheetApp.openById(id).getSheetByName('CONFIG').getDataRange().getValues()
    .filter(function (x) { return String(x[0]).trim() === kunci; })[0];
  return r ? r[1] : '';
}

/** Hitungan OCR hari ini di Script Properties; tambah > 0 menaikkan hitungan. */
function pakaiOcr_(hariIni, tambah) {
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  if (tambah && !lock.tryLock(30000)) return 0; // shortcut: gagal kunci = hitungan tidak naik (sangat jarang), cukup untuk 1 admin
  try {
    let n = hitunganOcr_(props.getProperty('OCR_HARIAN'), hariIni);
    if (tambah) { n += tambah; props.setProperty('OCR_HARIAN', JSON.stringify({ tgl: hariIni, n: n })); }
    return n;
  } finally {
    if (tambah) lock.releaseLock();
  }
}

/** Isi OCR_HARIAN -> hitungan hari ini. Isi rusak (mis. tertimpa token) dianggap 0 dan ditimpa saat OCR berikutnya,
 * supaya upload nota tidak macet dan isinya tidak pernah tampil di pesan error. */
function hitunganOcr_(teks, hariIni) {
  let h;
  try { h = JSON.parse(teks || '{}'); } catch (e) { return 0; }
  return h && h.tgl === hariIni ? Number(h.n) || 0 : 0;
}

function folderNota_(row) {
  try { return getOrCreateFolder_(DriveApp.getFolderById(String(row[6])), 'Nota'); } catch (e) {
    throw new Error('Folder klien "' + row[1] + '" tidak ditemukan di Drive. Periksa kolom Folder_ID di sheet KLIEN.');
  }
}

/** Link file nota, hanya jika file memang berada di folder Nota klien ini. */
function linkNota_(idKlien, fileId) {
  const folder = folderNota_(klienRow_(idKlien));
  let f;
  try { f = DriveApp.getFileById(String(fileId)); } catch (e) { throw new Error('File nota tidak ditemukan di Drive. Upload ulang notanya.'); }
  const p = f.getParents();
  while (p.hasNext()) if (p.next().getId() === folder.getId()) return f.getUrl();
  throw new Error('File nota bukan milik folder Nota klien ini.');
}

/** prompt kosong = OCR nota (file + OCR_PROMPT); prompt terisi = permintaan teks saja (impor Excel), base64 boleh kosong. */
function panggilPenyedia_(p, mime, base64, prompt) {
  if (p.jenis === 'gemini') return panggilGemini_(p, mime, base64, prompt);
  if (p.jenis === 'claude') return panggilClaude_(p, mime, base64, prompt);
  return panggilOpenAi_(p, mime, base64, prompt);
}

/** 5xx (mis. 503 model sibuk) biasanya sementara: coba ulang sesuai p.jeda sebelum pindah ke penyedia berikutnya. */
function kirimAi_(url, opsi, jeda) {
  opsi = Object.assign({ method: 'post', contentType: 'application/json', muteHttpExceptions: true }, opsi);
  let res = UrlFetchApp.fetch(url, opsi);
  (jeda || []).forEach(function (j) { if (res.getResponseCode() >= 500) { Utilities.sleep(j); res = UrlFetchApp.fetch(url, opsi); } });
  return res;
}

function panggilGemini_(p, mime, base64, prompt) {
  const parts = base64 ? [{ inlineData: { mimeType: mime, data: base64 } }] : [];
  parts.push({ text: prompt || OCR_PROMPT });
  const config = { responseMimeType: 'application/json' };
  if (!prompt) config.responseJsonSchema = OCR_SKEMA;
  const res = kirimAi_('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(p.model) + ':generateContent', {
    headers: { 'x-goog-api-key': p.key },
    payload: JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: config })
  }, p.jeda);
  if (res.getResponseCode() !== 200) throw new Error(pesanGagalGemini_(res.getResponseCode(), res.getContentText(), p.model));
  return bacaJawabanGemini_(res.getContentText());
}

function panggilClaude_(p, mime, base64, prompt) {
  const isi = base64 ? [{ type: mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: mime, data: base64 } }] : [];
  isi.push({ type: 'text', text: prompt || OCR_PROMPT_JSON });
  const res = kirimAi_(p.url, {
    headers: { 'x-api-key': p.key, 'anthropic-version': '2026-10-21' },
    payload: JSON.stringify({ model: p.model, max_tokens: 16000, messages: [{ role: 'user', content: isi }] })
  }, p.jeda);
  if (res.getResponseCode() !== 200) throw new Error(pesanGagalVendor_(p, res.getResponseCode(), res.getContentText()));
  return bacaJawabanClaude_(res.getContentText());
}

/** Vendor berformat OpenAI (OpenAI, Mistral, OpenRouter, Groq, dst.): hanya foto, PDF dilewati di jalankanOcr_. */
function panggilOpenAi_(p, mime, base64, prompt) {
  const teks = prompt || OCR_PROMPT_JSON; // tanpa file: isi berupa teks biasa (semua vendor format OpenAI menerimanya)
  const isi = base64 ? [{ type: 'text', text: teks }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + base64 } }] : teks;
  const res = kirimAi_(p.url, {
    headers: { Authorization: 'Bearer ' + p.key },
    payload: JSON.stringify({ model: p.model, messages: [{ role: 'user', content: isi }] })
  }, p.jeda);
  if (res.getResponseCode() !== 200) throw new Error(pesanGagalVendor_(p, res.getResponseCode(), res.getContentText()));
  return bacaJawabanOpenAi_(res.getContentText());
}

/** Cek token & model tanpa mengirim dokumen (endpoint daftar model, gratis). */
function cekPenyedia_(p) {
  const opsi = { muteHttpExceptions: true };
  let url;
  if (p.jenis === 'gemini') { url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(p.model); opsi.headers = { 'x-goog-api-key': p.key }; }
  else if (p.jenis === 'claude') { url = p.url.replace(/\/messages\/?$/, '/models/') + encodeURIComponent(p.model); opsi.headers = { 'x-api-key': p.key, 'anthropic-version': '2026-10-21' }; }
  else { url = p.url.replace(/\/chat\/completions\/?$/, '/models'); opsi.headers = { Authorization: 'Bearer ' + p.key }; } // shortcut: hanya token yang dicek, nama model baru ketahuan saat OCR
  const res = UrlFetchApp.fetch(url, opsi);
  if (res.getResponseCode() !== 200) {
    throw new Error(p.jenis === 'gemini' ? pesanGagalGemini_(res.getResponseCode(), res.getContentText(), p.model)
      : pesanGagalVendor_(p, res.getResponseCode(), res.getContentText()));
  }
}

// ---------------------------------------------------------------- logika murni

function cekFileNota_(mime, bytes) {
  if (!OCR_MIME[mime]) throw new Error('Jenis file tidak didukung. Hanya JPG, PNG, atau PDF yang diterima.');
  if (!bytes || !bytes.length) throw new Error('File kosong. Pilih file lain.');
  if (bytes.length > OCR_MAKS_BYTE) {
    throw new Error('Ukuran file ' + (bytes.length / 1048576).toFixed(1) + ' MB melebihi batas 5 MB. Perkecil atau kompres file terlebih dahulu.');
  }
  const b = function (i) { return bytes[i] & 255; }; // byte di Apps Script bertanda (-128..127)
  const cocok = mime === 'image/jpeg' ? b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF
    : mime === 'image/png' ? b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47
      : b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46; // %PDF
  if (!cocok) throw new Error('Isi file tidak sesuai dengan jenisnya (' + OCR_MIME[mime].toUpperCase() + '). File mungkin rusak atau hanya diganti ekstensinya.');
}

function namaFileNota_(hariIni, namaAda, ext) {
  let maks = 0;
  namaAda.forEach(function (n) {
    const m = new RegExp('^' + hariIni + '_(\\d+)').exec(n);
    if (m) maks = Math.max(maks, Number(m[1]));
  });
  return hariIni + '_' + ('00' + (maks + 1)).slice(-3) + '.' + ext;
}

/**
 * Daftar penyedia OCR berurutan dari Script Properties (props = objek biasa).
 * Kembalian: { daftar:[{nama,jenis,key,model,url,jeda}], lewati:[teks], kosong:[teks] }.
 * kosong = token belum diisi (sengaja tidak dipakai); lewati = token ada tapi pengaturan kurang lengkap.
 */
function penyediaOcr_(props, modelConfig) {
  const v = function (k) { return String(props[k] || '').trim(); };
  const koma = function (s) { return s.split(',').map(function (x) { return x.trim(); }).filter(String); };
  const daftar = [], lewati = [], kosong = [];
  const kunciGemini = v('GEMINI_API_KEY');
  if (kunciGemini) {
    koma(v('GEMINI_MODEL') || String(modelConfig || '').trim() || GEMINI_MODEL_DEFAULT).forEach(function (m) {
      daftar.push({ nama: 'gemini', jenis: 'gemini', key: kunciGemini, model: m });
    });
  } else kosong.push('gemini: GEMINI_API_KEY belum diisi');
  koma(v('OCR_CADANGAN').toLowerCase()).forEach(function (nama) {
    if (nama === 'gemini') return; // sudah di urutan pertama
    const N = nama.toUpperCase().replace(/[^A-Z0-9]/g, '_'), vendor = OCR_VENDOR[nama] || {};
    const key = v(N + '_API_KEY'), url = v(N + '_URL') || vendor.url, model = v(N + '_MODEL') || vendor.model;
    if (!key) { kosong.push(nama + ': ' + N + '_API_KEY belum diisi'); return; }
    if (!url) { lewati.push(nama + ': vendor tidak dikenal, isi ' + N + '_URL (alamat chat/completions vendor)'); return; }
    if (!model) { lewati.push(nama + ': isi ' + N + '_MODEL'); return; }
    daftar.push({ nama: nama, jenis: vendor.jenis || 'openai', key: key, model: model, url: url });
  });
  // Satu penyedia saja: tunggu lebih lama sebelum menyerah. Ada cadangan: cepat pindah.
  const jeda = daftar.length > 1 ? [2000] : [3000, 8000];
  daftar.forEach(function (p) { p.jeda = jeda; });
  return { daftar: daftar, lewati: lewati, kosong: kosong };
}

/** Coba penyedia satu per satu. panggil(p, mime, base64) -> objek JSON atau throw. */
function jalankanOcr_(daftar, mime, base64, panggil) {
  const gagal = [];
  for (let i = 0; i < daftar.length; i++) {
    const p = daftar[i];
    if (mime === 'application/pdf' && p.jenis === 'openai') { gagal.push({ p: p, pesan: 'tidak bisa membaca PDF' }); continue; }
    try { return { mentah: panggil(p, mime, base64), dari: p, gagal: gagal }; } catch (e) { gagal.push({ p: p, pesan: e.message }); }
  }
  return { mentah: null, dari: null, gagal: gagal };
}

function labelPenyedia_(p) { return p.nama + ' (' + p.model + ')'; }

/** Pesan untuk admin bila semua penyedia gagal: pesan penyedia utama + daftar cadangan yang juga gagal. */
function pesanOcrGagal_(gagal) {
  if (!gagal.length) return 'Tidak ada penyedia OCR yang bisa dipakai untuk file ini. Silakan input manual.';
  const lain = gagal.slice(1).map(function (g) { return labelPenyedia_(g.p); });
  return gagal[0].pesan + (lain.length ? ' Cadangan juga gagal: ' + lain.join(', ') + '.' : '');
}

/** Satu baris untuk _LOG: siapa yang membaca, siapa yang gagal, pengaturan yang dilewati. */
function ringkasOcr_(ai, lewati) {
  const bagian = [ai.dari ? 'dibaca oleh ' + labelPenyedia_(ai.dari) : 'semua penyedia gagal'];
  ai.gagal.forEach(function (g) { bagian.push('gagal ' + labelPenyedia_(g.p) + ': ' + g.pesan); });
  (lewati || []).forEach(function (x) { bagian.push('dilewati ' + x); });
  return bagian.join(' | ');
}

function pesanGagalVendor_(p, kode, isi) {
  let msg = '';
  try { const e = JSON.parse(isi).error; msg = typeof e === 'string' ? e : (e && e.message) || ''; } catch (x) {}
  const N = p.nama.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  if (kode === 401 || kode === 403) return 'Token ' + N + '_API_KEY ditolak (tidak valid, kedaluwarsa, atau saldo habis).';
  if (kode === 404) return 'Model "' + p.model + '" tidak tersedia di ' + p.nama + '. Periksa ' + N + '_MODEL.';
  if (kode === 429) return 'Batas pemakaian ' + p.nama + ' tercapai.';
  if (kode >= 500) return p.nama + ' sedang gangguan (kode ' + kode + ').';
  return p.nama + ' menolak permintaan (kode ' + kode + ')' + (msg ? ': ' + msg.slice(0, 200) : '') + '.';
}

function pesanGagalGemini_(kode, isi, model) {
  let msg = '';
  try { msg = JSON.parse(isi).error.message || ''; } catch (e) {}
  if (kode === 429) return 'Batas pemakaian Gemini sedang tercapai (terlalu banyak permintaan atau kuota habis). Tunggu beberapa menit lalu coba lagi. Kuota harian Gemini direset sekitar pukul 15.00 WIB. Sementara itu, transaksi bisa diinput manual.';
  if (kode === 401 || kode === 403) return 'Kunci Gemini (GEMINI_API_KEY) ditolak: tidak valid, kedaluwarsa, atau diblokir. Periksa kunci di Script Properties.';
  if (kode === 404) return 'Model Gemini "' + model + '" tidak tersedia. Ganti GEMINI_MODEL di Script Properties dengan model Flash yang tersedia.';
  if (kode >= 500) return 'Layanan Gemini sedang gangguan (kode ' + kode + (msg ? ': ' + msg.slice(0, 150) : '') + '). Coba lagi beberapa saat lagi, atau input manual.';
  return 'Gemini menolak permintaan (kode ' + kode + ')' + (msg ? ': ' + msg.slice(0, 200) : '') + '.';
}

function bacaJawabanGemini_(teksRespons) {
  let j;
  try { j = JSON.parse(teksRespons); } catch (e) { throw new Error('Jawaban Gemini tidak bisa dibaca. Coba lagi.'); }
  const kand = (j.candidates || [])[0];
  if (!kand || !kand.content) {
    const alasan = (j.promptFeedback && j.promptFeedback.blockReason) || (kand && kand.finishReason) || 'tanpa isi';
    throw new Error('Gemini tidak memberikan hasil (' + alasan + '). Coba foto yang lebih jelas, atau input manual.');
  }
  const teks = (kand.content.parts || []).filter(function (p) { return p.text && !p.thought; })
    .map(function (p) { return p.text; }).join('');
  try { return JSON.parse(teks); } catch (e) { throw new Error('Hasil OCR tidak berbentuk data yang valid. Coba lagi, atau input manual.'); }
}

/** Ambil objek JSON dari teks jawaban AI (boleh dibungkus ```json ... ``` atau diberi kalimat pengantar). */
function ambilJson_(teks) {
  const t = String(teks || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new Error('Hasil OCR tidak berbentuk data yang valid. Coba lagi, atau input manual.'); }
}

function bacaJawabanClaude_(teksRespons) {
  let j;
  try { j = JSON.parse(teksRespons); } catch (e) { throw new Error('Jawaban Claude tidak bisa dibaca.'); }
  if (j.stop_reason === 'refusal') throw new Error('Claude menolak membaca dokumen ini.');
  return ambilJson_((j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join(''));
}

function bacaJawabanOpenAi_(teksRespons) {
  let j;
  try { j = JSON.parse(teksRespons); } catch (e) { throw new Error('Jawaban vendor tidak bisa dibaca.'); }
  const isi = ((j.choices || [])[0] || {}).message ? j.choices[0].message.content : '';
  return ambilJson_(Array.isArray(isi) ? isi.map(function (x) { return x.text || ''; }).join('') : isi);
}

/** Rapikan hasil Gemini: angka -> number/null, teks -> string, struktur lengkap. */
function normOcr_(h) {
  h = h || {};
  const t = function (v) { return v == null || String(v).trim() === '' ? null : String(v).trim(); };
  const a = function (v) { // vendor tanpa skema bisa mengirim teks "1.500.000,50": pakai pembaca angka impor (ImportExcel.js)
    const n = angkaImport_(v);
    return typeof n === 'number' && isFinite(n) ? n : null;
  };
  const p = function (x) { x = x || {}; return { nama: t(x.nama), npwp: t(x.npwp) }; };
  return {
    jenis_dokumen: t(h.jenis_dokumen) || 'lainnya', tanggal: t(h.tanggal), nomor: t(h.nomor),
    penjual: p(h.penjual), pembeli: p(h.pembeli),
    items: (h.items || []).map(function (i) { i = i || {}; return { nama: t(i.nama) || '', qty: a(i.qty), harga_satuan: a(i.harga_satuan), jumlah: a(i.jumlah) }; }),
    dpp: a(h.dpp), ppn: a(h.ppn), diskon: a(h.diskon), total: a(h.total),
    cara_bayar: ['tunai', 'transfer'].indexOf(h.cara_bayar) !== -1 ? h.cara_bayar : 'tidak_diketahui'
  };
}

function digit_(s) { return String(s || '').replace(/[.\-\s]/g, ''); }
function hampir_(a, b, nItem) { return Math.abs(a - b) <= Math.max(nItem + 1, Math.abs(b) * 0.0005); } // toleransi pembulatan: ±1 rupiah per baris, atau 0,05%
function jumlahItem_(h) {
  return h.items.reduce(function (s, i) { return s + (i.jumlah != null ? i.jumlah : (i.qty || 0) * (i.harga_satuan || 0)); }, 0);
}

/** Arah transaksi dilihat dari posisi klien: klien = penjual -> penjualan; klien = pembeli -> pembelian. */
function arahTransaksi_(h, ctx) {
  const npwp = digit_(ctx.npwpKlien);
  const nama = function (s) { return String(s || '').toLowerCase().replace(/\b(pt|cv|ud|tbk)\b|[.,]/g, '').replace(/\s+/g, ' ').trim(); };
  const nk = nama(ctx.namaKlien);
  if (npwp && digit_(h.penjual.npwp) === npwp) return { arah: 'penjualan', pasti: true };
  if (npwp && digit_(h.pembeli.npwp) === npwp) return { arah: 'pembelian', pasti: true };
  if (nk && nama(h.penjual.nama) === nk) return { arah: 'penjualan', pasti: true };
  if (nk && nama(h.pembeli.nama) === nk) return { arah: 'pembelian', pasti: true };
  return { arah: 'pembelian', pasti: false };
}

/** Kembalian: [{ field: path di hasil OCR, pesan }]. */
function validasiOcr_(h, ctx) {
  const ragu = [];
  const tanda = function (field, pesan) { ragu.push({ field: field, pesan: pesan }); };
  const rp = function (n) { return Number(n).toLocaleString('id-ID'); };

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(h.tanggal || '');
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!h.tanggal) tanda('tanggal', 'Tanggal tidak terbaca.');
  else if (!d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) tanda('tanggal', 'Tanggal "' + h.tanggal + '" tidak valid.');
  else if (ctx.tahun && +m[1] !== ctx.tahun) tanda('tanggal', 'Tanggal ' + h.tanggal + ' di luar tahun buku ' + ctx.tahun + '.');
  if (!h.nomor) tanda('nomor', 'Nomor dokumen tidak terbaca.');

  const arah = arahTransaksi_(h, ctx);
  if (!arah.pasti) tanda('arah', 'Tidak bisa memastikan apakah ini pembelian atau penjualan (NPWP/nama klien tidak ditemukan di dokumen). Dianggap pembelian; periksa jenis input.');
  const lawan = arah.arah === 'penjualan' ? 'pembeli' : 'penjual';
  ['penjual', 'pembeli'].forEach(function (p) {
    const n = h[p].npwp;
    if (n && !/^\d{15,16}$/.test(digit_(n))) tanda(p + '.npwp', 'Format NPWP ' + p + ' "' + n + '" tidak valid (harus 15 atau 16 digit angka).');
  });
  if (!h[lawan].nama) tanda(lawan + '.nama', 'Nama ' + lawan + ' tidak terbaca.');
  if (!h[lawan].npwp && h.jenis_dokumen === 'faktur_pajak') tanda(lawan + '.npwp', 'NPWP ' + lawan + ' wajib ada di faktur pajak tetapi tidak terbaca.');

  ['dpp', 'ppn', 'diskon', 'total'].forEach(function (k) { if (h[k] != null && h[k] < 0) tanda(k, k.toUpperCase() + ' tidak boleh negatif.'); });
  const n = h.items.length;
  h.items.forEach(function (it, i) {
    const p = 'items.' + i + '.';
    if (it.qty == null || it.qty <= 0) tanda(p + 'qty', 'Baris ' + (i + 1) + ': qty tidak terbaca atau tidak lebih dari 0.');
    if (it.harga_satuan == null) tanda(p + 'harga_satuan', 'Baris ' + (i + 1) + ': harga satuan tidak terbaca.');
    else if (it.harga_satuan < 0) tanda(p + 'harga_satuan', 'Baris ' + (i + 1) + ': harga satuan tidak boleh negatif.');
    if (it.jumlah != null && it.jumlah < 0) tanda(p + 'jumlah', 'Baris ' + (i + 1) + ': jumlah tidak boleh negatif.');
    else if (it.jumlah != null && it.qty != null && it.harga_satuan != null && !hampir_(it.qty * it.harga_satuan, it.jumlah, 0)) {
      tanda(p + 'jumlah', 'Baris ' + (i + 1) + ': qty × harga (' + rp(it.qty * it.harga_satuan) + ') tidak sama dengan jumlah (' + rp(it.jumlah) + ').');
    }
  });

  const sum = jumlahItem_(h), disk = h.diskon || 0, ppn = h.ppn || 0;
  if (h.total == null) tanda('total', 'Total tidak terbaca.');
  if (n && h.dpp != null && !hampir_(sum - disk, h.dpp, n) && !hampir_(sum - disk, h.dpp + ppn, n)) {
    tanda('dpp', 'DPP ' + rp(h.dpp) + ' tidak cocok dengan jumlah item ' + rp(sum) + (disk ? ' dikurangi diskon ' + rp(disk) : '') + '.');
  }
  if (h.total != null) {
    const dpp = h.dpp != null ? h.dpp : sum - disk;
    // Total sah jika = DPP + PPN, atau = jumlah item - diskon (harga item sudah termasuk PPN, umum di struk).
    if (!hampir_(dpp + ppn, h.total, n) && !(n && hampir_(sum - disk, h.total, n))) {
      tanda('total', 'Total ' + rp(h.total) + ' tidak cocok dengan DPP + PPN (' + rp(dpp + ppn) + ')' + (n ? ' maupun jumlah item (' + rp(sum - disk) + ')' : '') + '.');
    }
  }
  if (h.ppn > 0 && h.dpp > 0 && (h.ppn / h.dpp < 0.10 || h.ppn / h.dpp > 0.125)) {
    tanda('ppn', 'PPN ' + rp(h.ppn) + ' bukan sekitar 11–12% dari DPP ' + rp(h.dpp) + '.');
  }
  if (h.cara_bayar === 'tidak_diketahui') tanda('cara_bayar', 'Cara bayar tidak tertulis (tunai/transfer). Pilih sendiri.');
  return ragu;
}

function cocokBarang_(nama, barang) {
  const n = String(nama || '').toLowerCase().trim();
  if (!n) return '';
  const persis = barang.filter(function (b) {
    return b.nama.toLowerCase().trim() === n || (b.alias || []).some(function (a) { return a.toLowerCase() === n; }); // alias = pernah dipetakan admin
  })[0];
  if (persis) return persis.kode;
  const mirip = barang.filter(function (b) {
    const bn = b.nama.toLowerCase().trim();
    return bn.length >= 4 && (n.indexOf(bn) !== -1 || bn.indexOf(n) !== -1);
  });
  return mirip.length === 1 ? mirip[0].kode : ''; // lebih dari satu kandidat = biarkan admin memilih
}

/** Akun utama (beban/persediaan untuk pembelian, pendapatan untuk penjualan). */
function saranAkunUtama_(h, ctx, arah, pihak) {
  const aktif = {};
  ctx.coa.forEach(function (a) { aktif[a.kode] = a; });
  const bukan = function (k) { return !aktif[k] || aktif[k].kasBank || k === '1152' || k === '3394'; }; // bukan kas/bank/PPN
  const sisi = arah === 'pembelian' ? 'D' : 'K';
  // 1) bukti terakhir dengan pihak yang sama, di sheet jurnal mana pun
  const kunci = String(pihak || '').toLowerCase();
  const sumber = ['KAS', 'BANK', 'JM'].map(function (s) { return (ctx.saran[s] || {})[kunci]; }).filter(Boolean);
  for (let i = 0; i < sumber.length; i++) {
    const b = sumber[i].baris.filter(function (x) { return x.sisi === sisi && !bukan(x.akun); })[0];
    if (b) return { akun: b.akun, dari: 'Bukti terakhir ' + sumber[i].pihak + ' (' + sumber[i].noBukti + ')' };
  }
  // 2) kata di nama barang yang muncul di nama akun
  const awalan = arah === 'pembelian' ? ['6', '7', '115'] : ['5'];
  const kata = h.items.map(function (i) { return i.nama.toLowerCase(); }).join(' ').split(/[^a-z0-9]+/)
    .filter(function (w) { return w.length >= 4; });
  const cocok = ctx.coa.filter(function (a) {
    return awalan.some(function (p) { return a.kode.indexOf(p) === 0; }) && kata.some(function (w) { return a.nama.toLowerCase().indexOf(w) !== -1; });
  })[0];
  if (cocok) return { akun: cocok.kode, dari: 'Kecocokan kata pada nama barang' };
  return { akun: '', dari: '' };
}

/** Bagi PPN ke baris register sebanding nilai baris; sisa pembulatan ke baris terakhir. */
function bagiPpn_(ppn, nilai) {
  const tot = nilai.reduce(function (s, x) { return s + x; }, 0);
  if (!ppn || !tot) return nilai.map(function () { return 0; });
  let sisa = ppn;
  return nilai.map(function (x, i) {
    if (i === nilai.length - 1) return Math.round(sisa * 100) / 100;
    const v = Math.round(ppn * x / tot);
    sisa -= v;
    return v;
  });
}

/**
 * Draft form (bentuk sama dengan data simpanTransaksi). ragu = nama field form yang perlu ditandai kuning.
 * ctx: { tahun, jenis, coa:[{kode,nama,kasBank}], barang:[{kode,nama}], saran:{sheet:{pihak:..}}, npwpKlien, namaKlien }
 */
function susunDraft_(h, ctx) {
  const a = arahTransaksi_(h, ctx), beli = a.arah === 'pembelian';
  const lawan = beli ? h.penjual : h.pembeli;
  const v = validasiOcr_(h, ctx).map(function (x) { return x.field; });
  const ada = function (f) { return v.some(function (x) { return x === f || x.indexOf(f + '.') === 0; }); };
  const aktif = {};
  ctx.coa.forEach(function (x) { aktif[x.kode] = true; });
  const akun = function (k) { return aktif[k] ? k : ''; };

  const header = { tanggal: ada('tanggal') && !/^\d{4}-\d{2}-\d{2}$/.test(h.tanggal || '') ? '' : (h.tanggal || ''),
    noBukti: h.nomor || '', pihak: lawan.nama || '' };
  const raguHeader = [];
  if (ada('tanggal')) raguHeader.push('tanggal');
  if (ada('nomor')) raguHeader.push('noBukti');
  if (ada(beli ? 'penjual' : 'pembeli')) raguHeader.push('pihak');

  // Jurnal
  const sum = jumlahItem_(h), ppn = h.ppn || 0;
  const dpp = h.dpp != null ? h.dpp : h.total != null ? h.total - ppn : sum - (h.diskon || 0);
  const total = h.total != null ? h.total : dpp + ppn;
  const sheetJurnal = h.cara_bayar === 'tunai' ? 'KAS' : h.cara_bayar === 'transfer' ? 'BANK' : 'JM';
  const lawanKas = h.cara_bayar === 'tunai' ? akun('1101') : h.cara_bayar === 'transfer' ? akun('1111') : akun(beli ? '3331' : '1130');
  const utama = saranAkunUtama_(h, ctx, a.arah, lawan.nama);
  const baris = [];
  if (beli) {
    baris.push({ akun: utama.akun, debet: dpp, kredit: '' });
    if (ppn) baris.push({ akun: akun('1152'), debet: ppn, kredit: '' });
    baris.push({ akun: lawanKas, debet: '', kredit: total });
  } else {
    baris.push({ akun: lawanKas, debet: total, kredit: '' });
    baris.push({ akun: utama.akun, debet: '', kredit: dpp });
    if (ppn) baris.push({ akun: akun('3394'), debet: '', kredit: ppn });
  }
  const raguJurnal = raguHeader.slice();
  const iUtama = beli ? 0 : 1, utamaRagu = !utama.akun || utama.dari.indexOf('Kecocokan') === 0; // saran dari kata saja = perlu dicek
  baris.forEach(function (b, i) { if (!b.akun || (i === iUtama && utamaRagu)) raguJurnal.push('baris.' + i + '.akun'); });
  if (ada('total') || ada('dpp') || ada('ppn')) baris.forEach(function (b, i) { raguJurnal.push('baris.' + i + '.debet', 'baris.' + i + '.kredit'); });
  const namaItem = h.items.map(function (i) { return i.nama; }).filter(String).join(', ');
  const jurnal = Object.assign({ sheet: sheetJurnal,
    uraian: (beli ? 'Pembelian dari ' : 'Penjualan ke ') + (lawan.nama || '?') + (namaItem ? ': ' + namaItem : ''),
    catatan: 'OCR ' + h.jenis_dokumen.replace('_', ' '), baris: baris, ragu: raguJurnal, saranAkun: utama.dari }, header);
  if (jurnal.uraian.length > 150) jurnal.uraian = jurnal.uraian.slice(0, 147) + '...';

  // Register (hanya modul yang punya register, dan bila ada daftar barang)
  let register = null;
  const sheetReg = beli ? 'REGISTER_BELI' : 'REGISTER_JUAL';
  if (ctx.saran[sheetReg] && h.items.length) {
    const nilai = h.items.map(function (i) { return i.jumlah != null ? i.jumlah : (i.qty || 0) * (i.harga_satuan || 0); });
    const ppnBaris = bagiPpn_(ppn, nilai);
    const raguReg = raguHeader.slice();
    const brs = h.items.map(function (it, i) {
      const kode = cocokBarang_(it.nama, ctx.barang);
      if (!kode) raguReg.push('baris.' + i + '.kodeBarang');
      if (ada('items.' + i + '.qty')) raguReg.push('baris.' + i + '.qty');
      if (ada('items.' + i + '.harga_satuan') || ada('items.' + i + '.jumlah') || h.diskon) raguReg.push('baris.' + i + '.harga');
      if (ada('ppn') || ada('total')) raguReg.push('baris.' + i + '.ppn');
      return { kodeBarang: kode, namaOcr: it.nama, qty: it.qty == null ? '' : it.qty,
        harga: it.harga_satuan == null ? '' : it.harga_satuan, ppn: ppnBaris[i], pph22: '' };
    });
    const cara = h.cara_bayar === 'tunai' ? 'Kas' : h.cara_bayar === 'transfer' ? 'Bank' : '';
    if (!cara) raguReg.push('caraBayar');
    register = Object.assign({ sheet: sheetReg, caraBayar: cara, baris: brs, ragu: raguReg,
      catatanDiskon: h.diskon ? 'Ada diskon ' + Number(h.diskon).toLocaleString('id-ID') + ' yang tidak punya kolom di register: sesuaikan harga satuan.' : '' }, header);
    if (!beli) { register.noFaktur = h.jenis_dokumen === 'faktur_pajak' ? (h.nomor || '') : ''; register.noBukpot = ''; register.tglBukpot = ''; }
  }
  return { arah: a.arah, arahPasti: a.pasti, jurnal: jurnal, register: register };
}

if (typeof module !== 'undefined') {
  module.exports = { cekFileNota_: cekFileNota_, namaFileNota_: namaFileNota_, pesanGagalGemini_: pesanGagalGemini_,
    hitunganOcr_: hitunganOcr_, penyediaOcr_: penyediaOcr_, jalankanOcr_: jalankanOcr_, pesanOcrGagal_: pesanOcrGagal_, ringkasOcr_: ringkasOcr_,
    pesanGagalVendor_: pesanGagalVendor_, ambilJson_: ambilJson_, bacaJawabanClaude_: bacaJawabanClaude_, bacaJawabanOpenAi_: bacaJawabanOpenAi_,
    bacaJawabanGemini_: bacaJawabanGemini_, normOcr_: normOcr_, validasiOcr_: validasiOcr_, arahTransaksi_: arahTransaksi_,
    cocokBarang_: cocokBarang_, saranAkunUtama_: saranAkunUtama_, bagiPpn_: bagiPpn_, susunDraft_: susunDraft_, OCR_SKEMA: OCR_SKEMA };
}
