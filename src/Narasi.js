/**
 * Tahap 2.5 - Narasi analisa (Claude) & PDF ber-kop surat.
 * Alur: Tampilkan laporan -> "Buat narasi" (hanya bila periode Final/Locked) -> narasi tampil di kotak teks untuk DIEDIT manusia
 * -> centang "sudah diperiksa" -> "Buat PDF": salin template kop surat (Google Docs), isi placeholder, export PDF ke folder klien.
 * Narasi tidak pernah disimpan atau dipakai otomatis: PDF hanya memakai teks yang dikirim balik dari kotak edit.
 * Butuh: Script Property ANTHROPIC_API_KEY; baris TEMPLATE_KOP_ID (ID Google Docs template) di CONFIG MASTER_ADMIN.
 * Opsional di CONFIG MASTER_ADMIN: NARASI_CONTOH_GAYA (contoh narasi untuk ditiru gayanya), CLAUDE_MODEL.
 * Placeholder template: {{NAMA_KLIEN}} {{PERIODE}} {{TANGGAL}} (boleh di header/footer), {{NARASI}} dan {{TABEL_LAPORAN}}
 * (masing-masing di paragraf sendiri pada isi dokumen).
 */
var CLAUDE_MODEL_DEFAULT = 'claude-opus-5-5';
var NARASI_SISTEM = [
  'Anda analis laporan keuangan di kantor konsultan pajak & akuntansi Indonesia.',
  'Tulis narasi analisa atas laporan keuangan klien yang diberikan.',
  'Aturan:',
  '- Pakai HANYA angka yang ada di tabel. Jangan mengarang angka, persentase, atau fakta yang tidak bisa dihitung dari tabel.',
  '- Persentase/rasio boleh dihitung dari angka tabel; bulatkan 1 desimal.',
  '- Bahasa Indonesia baku. Tulis teks biasa per paragraf (pisahkan dengan baris kosong), tanpa markdown, tanpa judul.',
  '- Bila ada contoh gaya, tiru gaya bahasa, panjang, dan susunannya, tetapi isinya harus dari angka laporan ini.'
].join('\n');

// ---------------------------------------------------------------- fungsi publik (dipanggil dari WebApp)

/** Mengembalikan { narasi } untuk diedit di WebApp. Tidak menyimpan apa pun. */
function buatNarasi(sesi, idKlien, periode, format) {
  const d = laporanFinal_(sesi, idKlien, periode, format);
  const key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('Kunci Claude belum diisi. Tambahkan ANTHROPIC_API_KEY di Project Settings > Script Properties.');
  const model = String(configMaster_('CLAUDE_MODEL') || CLAUDE_MODEL_DEFAULT).trim();
  const contoh = String(configMaster_('NARASI_CONTOH_GAYA') || '').trim();
  const ss = bukaKlien_(idKlien);
  const narasi = panggilClaude_(key, model, promptNarasi_(klienRow_(idKlien)[1], labelPeriode_(d.periode, tahunBuku_(ss)), d.laporan, contoh));
  catatLog_(ss, wajibAkses(sesi, idKlien), 'narasi AI', '', '', '', 'Periode ' + d.periode + ' (' + model + ')', '');
  return { narasi: narasi };
}

/** narasi = teks hasil edit manusia. Mengembalikan { nama, url, unduh } seperti exportLaporan. */
function buatPdfNarasi(sesi, idKlien, periode, format, narasi, sudahDiperiksa) {
  if (sudahDiperiksa !== true) throw new Error('Periksa & edit narasi dulu, lalu centang "Narasi sudah saya periksa".');
  const paragraf = pecahParagraf_(narasi);
  if (!paragraf.length) throw new Error('Narasi kosong. Buat atau tulis narasi dulu.');
  const d = laporanFinal_(sesi, idKlien, periode, format);
  const email = wajibAkses(sesi, idKlien);
  const templateId = String(configMaster_('TEMPLATE_KOP_ID') || '').trim();
  if (!templateId) throw new Error('Isi baris TEMPLATE_KOP_ID (ID Google Docs template kop surat) di sheet CONFIG MASTER_ADMIN terlebih dahulu.');
  const r = klienRow_(idKlien);
  const ss = bukaKlien_(idKlien);
  const folder = DriveApp.getFolderById(String(r[6]));
  const p = validasiPeriode_(periode, format);
  const nama = namaFileExport_(r[1], tahunBuku_(ss), p, 'pdf', false).replace('_LapKeu_', '_Analisa_');
  let template;
  try { template = DriveApp.getFileById(templateId); } catch (e) { throw new Error('Template kop surat tidak ditemukan. Periksa TEMPLATE_KOP_ID di CONFIG MASTER_ADMIN.'); }
  const temp = template.makeCopy('_TEMP_' + nama.replace(/\.pdf$/, ''), folder);
  try {
    const doc = DocumentApp.openById(temp.getId());
    const tgl = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'd-M-yyyy').split('-');
    const isi = { NAMA_KLIEN: String(r[1]), PERIODE: labelPeriode_(d.periode, tahunBuku_(ss)), TANGGAL: tgl[0] + ' ' + NAMA_BULAN[tgl[1] - 1] + ' ' + tgl[2] };
    [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(Boolean).forEach(function (bag) {
      Object.keys(isi).forEach(function (k) { bag.replaceText('\\{\\{' + k + '\\}\\}', isi[k]); });
    });
    const body = doc.getBody();
    gantiParagraf_(body, 'NARASI', function (i) {
      paragraf.forEach(function (t, j) { body.insertParagraph(i + j, t).setAlignment(DocumentApp.HorizontalAlignment.JUSTIFY); });
    });
    gantiParagraf_(body, 'TABEL_LAPORAN', function (i) {
      d.laporan.forEach(function (l) {
        body.insertParagraph(i++, l.judul[1] || l.nama).setHeading(DocumentApp.ParagraphHeading.HEADING3);
        if (l.baris.length) body.insertTable(i++, [l.header].concat(l.baris)).editAsText().setFontSize(8);
      });
    });
    doc.saveAndClose();
    const lama = folder.getFilesByName(nama);
    while (lama.hasNext()) lama.next().setTrashed(true);
    const file = folder.createFile(temp.getAs('application/pdf').setName(nama));
    catatLog_(ss, email, 'export pdf narasi', '', '', '', nama, '');
    return { nama: nama, url: file.getUrl(), unduh: 'https://drive.google.com/uc?export=download&id=' + file.getId() };
  } finally {
    temp.setTrashed(true);
  }
}

// ---------------------------------------------------------------- akses layanan

/** Laporan periode itu, hanya bila semua bulannya Final/Locked (angka DRAFT tidak boleh dinarasikan). */
function laporanFinal_(sesi, idKlien, periode, format) {
  const d = muatLaporan(sesi, idKlien, periode, format);
  if (d.draft) throw new Error('Narasi & PDF hanya untuk periode berstatus Final/Locked. Final-kan periode ini dulu di halaman Proses.');
  if (!d.adaInput) throw new Error('Belum ada transaksi: tidak ada angka untuk dianalisa.');
  return d;
}

/** Placeholder {{nama}} harus berada di paragraf sendiri; isi(i) menyisipkan elemen mulai indeks i, lalu paragraf placeholder dibuang. */
function gantiParagraf_(body, nama, isi) {
  const ketemu = body.findText('\\{\\{' + nama + '\\}\\}');
  if (!ketemu) throw new Error('Template kop surat tidak punya placeholder {{' + nama + '}}.');
  let par = ketemu.getElement();
  while (par.getType() !== DocumentApp.ElementType.PARAGRAPH && par.getType() !== DocumentApp.ElementType.LIST_ITEM) par = par.getParent();
  if (par.getParent().getType() !== DocumentApp.ElementType.BODY_SECTION) throw new Error('Placeholder {{' + nama + '}} harus di paragraf sendiri pada isi dokumen (bukan di tabel/header).');
  const i = body.getChildIndex(par);
  isi(i);
  if (body.getChildIndex(par) === body.getNumChildren() - 1) par.setText(''); // paragraf terakhir dokumen tidak boleh dihapus
  else par.removeFromParent();
}

function panggilClaude_(key, model, pesan) {
  const opsi = {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    payload: JSON.stringify({
      model: model, max_tokens: 16000,
      // shortcut: effort low agar jawaban cepat (UrlFetchApp tidak bisa streaming); naikkan ke medium bila narasi kurang tajam.
      output_config: { effort: 'low' },
      fallbacks: 'default', // bila model menolak (refusal), API mengulang di model cadangan
      system: NARASI_SISTEM,
      messages: [{ role: 'user', content: pesan }]
    })
  };
  let res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', opsi);
  [3000, 8000].forEach(function (jeda) { // 5xx/529 (overloaded) biasanya sementara
    if (res.getResponseCode() >= 500) { Utilities.sleep(jeda); res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', opsi); }
  });
  if (res.getResponseCode() !== 200) throw new Error(pesanGagalClaude_(res.getResponseCode(), res.getContentText(), model));
  return bacaJawabanClaude_(res.getContentText());
}

// ---------------------------------------------------------------- logika murni

function labelPeriode_(periode, tahun) {
  return periode === 'Tahunan' ? 'Tahun ' + tahun : 'Bulan ' + NAMA_BULAN[periode - 1] + ' ' + tahun;
}

/** Tabel laporan -> teks (kolom dipisah " | ") untuk prompt. */
function promptNarasi_(namaKlien, labelPeriode, laporan, contoh) {
  const tabel = laporan.map(function (l) {
    const baris = [l.header].concat(l.baris).map(function (r) { return r.map(function (v) { return String(v).trim(); }).join(' | '); });
    return '## ' + l.nama + '\n' + l.judul.join('\n') + '\n' + baris.join('\n');
  }).join('\n\n');
  return (contoh ? '<contoh_gaya>\n' + contoh + '\n</contoh_gaya>\n\n' : '') +
    'Klien: ' + namaKlien + '\nPeriode: ' + labelPeriode + '\n\n<laporan>\n' + tabel + '\n</laporan>\n\nTulis narasi analisanya.';
}

function bacaJawabanClaude_(teksRespons) {
  let j;
  try { j = JSON.parse(teksRespons); } catch (e) { throw new Error('Jawaban Claude tidak bisa dibaca. Coba lagi.'); }
  if (j.stop_reason === 'refusal') throw new Error('Claude menolak membuat narasi untuk data ini. Tulis narasi manual.');
  const teks = (j.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('').trim();
  if (!teks) throw new Error('Claude tidak memberikan narasi. Coba lagi.');
  return j.stop_reason === 'max_tokens' ? teks + '\n\n[NARASI TERPOTONG - lengkapi manual]' : teks;
}

function pesanGagalClaude_(kode, isi, model) {
  let msg = '';
  try { msg = JSON.parse(isi).error.message || ''; } catch (e) {}
  if (kode === 401 || kode === 403) return 'Kunci Claude (ANTHROPIC_API_KEY) ditolak: tidak valid atau tidak punya akses. Periksa kunci di Script Properties.';
  if (kode === 404) return 'Model Claude "' + model + '" tidak tersedia. Isi baris CLAUDE_MODEL di CONFIG MASTER_ADMIN dengan model yang tersedia.';
  if (kode === 429) return 'Batas pemakaian Claude sedang tercapai. Tunggu beberapa menit lalu coba lagi.';
  if (kode >= 500) return 'Layanan Claude sedang sibuk/gangguan (kode ' + kode + '). Coba lagi beberapa saat lagi.';
  return 'Claude menolak permintaan (kode ' + kode + ')' + (msg ? ': ' + msg.slice(0, 200) : '') + '.';
}

/** Teks -> paragraf (dipisah baris kosong); baris tunggal di dalam paragraf digabung spasi. */
function pecahParagraf_(teks) {
  return String(teks || '').replace(/\r/g, '').split(/\n\s*\n/)
    .map(function (p) { return p.split('\n').map(function (x) { return x.trim(); }).filter(String).join(' '); })
    .filter(String);
}

if (typeof module !== 'undefined') {
  module.exports = { promptNarasi_: promptNarasi_, bacaJawabanClaude_: bacaJawabanClaude_, pesanGagalClaude_: pesanGagalClaude_,
    pecahParagraf_: pecahParagraf_, labelPeriode_: labelPeriode_ };
}
