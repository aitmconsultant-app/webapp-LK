// Jalankan: node tests/ocr.test.js
const assert = require('assert');
const O = require('../src/Ocr.js');
const T = require('../src/Transaksi.js');
Object.assign(global, T, require('../src/ImportExcel.js')); // di Apps Script semua file berbagi satu ruang global

// --- angka teks dari vendor tanpa skema (format Indonesia) tidak boleh salah baca
const teks = O.normOcr_({ total: 'Rp 1.500.000,50', dpp: '1.351.351', items: [{ nama: 'x', qty: '2', harga_satuan: '750.000', jumlah: 'abc' }] });
assert.deepStrictEqual([teks.total, teks.dpp, teks.items[0].qty, teks.items[0].harga_satuan, teks.items[0].jumlah], [1500000.5, 1351351, 2, 750000, null]);

// --- cek file: jenis, ukuran, isi (byte bertanda seperti di Apps Script)
const jpg = [-1, -40, -1, 0], png = [-119, 80, 78, 71], pdf = [37, 80, 68, 70];
O.cekFileNota_('image/jpeg', jpg); O.cekFileNota_('image/png', png); O.cekFileNota_('application/pdf', pdf);
assert.throws(() => O.cekFileNota_('image/gif', jpg), /Hanya JPG, PNG, atau PDF/);
assert.throws(() => O.cekFileNota_('application/pdf', jpg), /tidak sesuai dengan jenisnya \(PDF\)/);
assert.throws(() => O.cekFileNota_('image/png', []), /File kosong/);
const besar = new Array(5 * 1024 * 1024 + 1).fill(0); besar[0] = 37; besar[1] = 80; besar[2] = 68; besar[3] = 70;
assert.throws(() => O.cekFileNota_('application/pdf', besar), /melebihi batas 5 MB/);

// --- nama file: tanggal upload + nomor urut (lanjut dari nomor terbesar)
assert.strictEqual(O.namaFileNota_('2026-12-05', [], 'pdf'), '2026-12-05_001.pdf');
assert.strictEqual(O.namaFileNota_('2026-12-05', ['2026-12-05_001.jpg', '2026-12-05_007.pdf', '2026-12-04_009.pdf'], 'png'), '2026-12-05_008.png');

// --- pesan error Gemini ramah
assert.match(O.pesanGagalGemini_(429, '{}', 'm'), /Batas pemakaian Gemini.*input manual/);
assert.match(O.pesanGagalGemini_(403, '{}', 'm'), /GEMINI_API_KEY/);
assert.match(O.pesanGagalGemini_(404, '{}', 'gemini-x'), /"gemini-x" tidak tersedia/);
assert.match(O.pesanGagalGemini_(400, '{"error":{"message":"bad schema"}}', 'm'), /kode 400\): bad schema/);
assert.match(O.pesanGagalGemini_(503, '', 'm'), /gangguan/);

// --- membaca jawaban Gemini (abaikan bagian "thought")
const jawab = t => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'pikir', thought: true }, { text: t }] } }] });
assert.deepStrictEqual(O.bacaJawabanGemini_(jawab('{"a":1}')), { a: 1 });
assert.throws(() => O.bacaJawabanGemini_(jawab('bukan json')), /tidak berbentuk data/);
assert.throws(() => O.bacaJawabanGemini_('{"promptFeedback":{"blockReason":"SAFETY"}}'), /SAFETY/);

// --- data contoh: klien membeli dari CV Alfa, transfer
const ctx = {
  tahun: 2026, npwpKlien: '01.234.567.8-901.000', namaKlien: 'PT Maju Jaya',
  coa: [{ kode: '1101', nama: 'KAS', kasBank: true }, { kode: '1111', nama: 'BANK UTAMA', kasBank: true }, { kode: '1130', nama: 'PIUTANG USAHA' },
    { kode: '1151', nama: 'PERSEDIAAN BARANG DAGANGAN' }, { kode: '1152', nama: 'PPN MASUKAN' }, { kode: '3331', nama: 'HUTANG USAHA' },
    { kode: '3394', nama: 'PPN KELUARAN' }, { kode: '5501', nama: 'PENJUALAN' }, { kode: '6611', nama: 'BIAYA BENSIN & TOL' }, { kode: '7731', nama: 'LISTRIK' }],
  barang: [{ kode: 'BRG-001', nama: 'Printer' }, { kode: 'BRG-002', nama: 'Tinta' }],
  saran: { KAS: {}, BANK: {}, JM: {}, REGISTER_BELI: {}, REGISTER_JUAL: {} }
};
const nota = (ubah = {}) => O.normOcr_(Object.assign({
  jenis_dokumen: 'faktur_pajak', tanggal: '2026-03-05', nomor: '010.000-26.00000001',
  penjual: { nama: 'CV Alfa', npwp: '02.111.222.3-444.000' }, pembeli: { nama: 'PT Maju Jaya', npwp: '01.234.567.8-901.000' },
  items: [{ nama: 'Printer Epson L3210', qty: 2, harga_satuan: 1000000, jumlah: 2000000 }, { nama: 'Tinta hitam', qty: 10, harga_satuan: 50000, jumlah: 500000 }],
  dpp: 2500000, ppn: 275000, diskon: null, total: 2775000, cara_bayar: 'transfer' }, ubah));
const fields = (h, c = ctx) => O.validasiOcr_(h, c).map(x => x.field);

assert.deepStrictEqual(fields(nota()), []); // dokumen bersih: tidak ada tanda kuning
assert.deepStrictEqual(O.arahTransaksi_(nota(), ctx), { arah: 'pembelian', pasti: true });
assert.deepStrictEqual(O.arahTransaksi_(nota({ penjual: { nama: 'PT. Maju Jaya', npwp: null }, pembeli: { nama: 'Toko A', npwp: null } }), ctx), { arah: 'penjualan', pasti: true });

// validasi
assert.deepStrictEqual(fields(nota({ tanggal: '2026-02-30' })), ['tanggal']);
assert.deepStrictEqual(fields(nota({ tanggal: '2025-12-31' })), ['tanggal']);
assert.deepStrictEqual(fields(nota({ tanggal: null, nomor: null })), ['tanggal', 'nomor']);
assert.deepStrictEqual(fields(nota({ penjual: { nama: 'CV Alfa', npwp: '02.111.222' } })), ['penjual.npwp']);
assert.deepStrictEqual(fields(nota({ penjual: { nama: 'CV Alfa', npwp: null } })), ['penjual.npwp']); // wajib di faktur pajak
assert.deepStrictEqual(fields(nota({ jenis_dokumen: 'struk', penjual: { nama: 'CV Alfa', npwp: null } })), []);
assert.deepStrictEqual(fields(nota({ total: 2775003 })), []); // selisih pembulatan masih diterima
assert.deepStrictEqual(fields(nota({ total: 2875000 })), ['total']);
assert.deepStrictEqual(fields(nota({ dpp: 2400000, total: 2675000 })), ['dpp']);
assert.deepStrictEqual(fields(nota({ ppn: 500000, total: 3000000 })), ['ppn']); // PPN 20% dari DPP
assert.ok(fields(nota({ ppn: -1 })).includes('ppn'));
assert.deepStrictEqual(fields(nota({ items: [{ nama: 'Printer', qty: 2, harga_satuan: 1000000, jumlah: 2100000 }, { nama: 'Tinta', qty: 10, harga_satuan: 50000, jumlah: 500000 }], dpp: 2600000, ppn: 286000, total: 2886000 })), ['items.0.jumlah']);
assert.deepStrictEqual(fields(nota({ cara_bayar: 'cek' })), ['cara_bayar']);
// struk: harga sudah termasuk PPN, tanpa DPP
assert.deepStrictEqual(fields(nota({ jenis_dokumen: 'struk', dpp: null, ppn: null, total: 2500000 })), []);
// diskon
assert.deepStrictEqual(fields(nota({ diskon: 100000, dpp: 2400000, ppn: 264000, total: 2664000 })), []);
// arah tidak pasti
assert.deepStrictEqual(fields(nota({ pembeli: { nama: 'Orang lain', npwp: null } })), ['arah']);

// --- draft jurnal pembelian via transfer -> BANK: D persediaan/beban, D PPN masukan, K bank
let d = O.susunDraft_(nota(), ctx);
assert.strictEqual(d.jurnal.sheet, 'BANK');
assert.deepStrictEqual(d.jurnal.baris.map(b => [b.akun, b.debet, b.kredit]),
  [['', 2500000, ''], ['1152', 275000, ''], ['1111', '', 2775000]]); // nama barang tidak cocok akun: akun utama kosong
assert.ok(d.jurnal.ragu.includes('baris.0.akun'));
assert.strictEqual(d.jurnal.pihak, 'CV Alfa');
assert.strictEqual(d.jurnal.noBukti, '010.000-26.00000001');
// draft register: barang cocok dari nama, PPN dibagi sebanding nilai baris
assert.strictEqual(d.register.sheet, 'REGISTER_BELI');
assert.deepStrictEqual(d.register.baris.map(b => [b.kodeBarang, b.ppn]), [['BRG-001', 220000], ['BRG-002', 55000]]);
assert.strictEqual(d.register.caraBayar, 'Bank');
// draft yang sudah dikoreksi admin lolos validasi server Tahap 1.5
const ctxSimpan = { tahun: 2026, akunAktif: { '6611': 1, '1152': 1, '1111': 1 }, barangAktif: { 'BRG-001': 1, 'BRG-002': 1 }, buktiAktif: {} };
const dj = JSON.parse(JSON.stringify(d.jurnal)); dj.baris[0].akun = '6611';
T.validasiTransaksi_(dj, ctxSimpan);
T.validasiTransaksi_(d.register, ctxSimpan);

// saran akun: bukti terakhir pihak yang sama didahulukan; lalu kecocokan kata
const ctx2 = Object.assign({}, ctx, { saran: Object.assign({}, ctx.saran, { KAS: { 'cv alfa': { pihak: 'CV Alfa', noBukti: 'KK-9', baris: [{ akun: '1101', sisi: 'K' }, { akun: '7731', sisi: 'D' }] } } }) });
assert.strictEqual(O.susunDraft_(nota(), ctx2).jurnal.baris[0].akun, '7731');
assert.ok(!O.susunDraft_(nota(), ctx2).jurnal.ragu.includes('baris.0.akun'));
const bensin = nota({ jenis_dokumen: 'struk', items: [{ nama: 'Bensin Pertamax', qty: 1, harga_satuan: 300000, jumlah: 300000 }], dpp: null, ppn: null, total: 300000, cara_bayar: 'tunai', penjual: { nama: 'SPBU 54', npwp: null } });
d = O.susunDraft_(bensin, ctx);
assert.strictEqual(d.jurnal.sheet, 'KAS');
assert.deepStrictEqual(d.jurnal.baris.map(b => [b.akun, b.debet, b.kredit]), [['6611', 300000, ''], ['1101', '', 300000]]);
assert.ok(d.jurnal.ragu.includes('baris.0.akun')); // saran dari kata tetap ditandai untuk dicek

// penjualan kredit -> JM: D piutang, K penjualan, K PPN keluaran
const jual = nota({ penjual: { nama: 'PT Maju Jaya', npwp: '012345678901000' }, pembeli: { nama: 'Toko B', npwp: null }, jenis_dokumen: 'invoice', cara_bayar: 'tidak_diketahui',
  items: [{ nama: 'Penjualan printer', qty: 1, harga_satuan: 2500000, jumlah: 2500000 }] });
d = O.susunDraft_(jual, ctx);
assert.strictEqual(d.arah, 'penjualan');
assert.deepStrictEqual(d.jurnal.baris.map(b => [b.akun, b.debet, b.kredit]), [['1130', 2775000, ''], ['5501', '', 2500000], ['3394', '', 275000]]);
assert.strictEqual(d.register.sheet, 'REGISTER_JUAL');
assert.ok(d.register.ragu.includes('caraBayar'));

// klien Jasa (tanpa register) -> hanya draft jurnal
assert.strictEqual(O.susunDraft_(nota(), Object.assign({}, ctx, { saran: { KAS: {}, BANK: {}, JM: {} } })).register, null);

// bagi PPN: sisa pembulatan ke baris terakhir, jumlah tetap
const bagi = O.bagiPpn_(100, [1, 1, 1]);
assert.deepStrictEqual(bagi, [33, 33, 34]);

// --- Sumber & Link_Bukti ditulis di kolom yang benar
const rows = T.bangunBaris_(Object.assign({}, T.validasiTransaksi_(dj, ctxSimpan), { sumber: 'OCR', linkBukti: 'https://drive.google.com/file/d/x' }), 'TX-1', s => s);
assert.deepStrictEqual([rows[0][9], rows[0][10]], ['OCR', "'https://drive.google.com/file/d/x"]);
const rr = T.bangunBaris_(Object.assign({}, T.validasiTransaksi_(d.register.sheet === 'REGISTER_JUAL' ? Object.assign({}, d.register, { caraBayar: 'Kredit', baris: [{ kodeBarang: 'BRG-001', qty: 1, harga: 1 }] }) : d.register, ctxSimpan), { sumber: 'OCR', linkBukti: 'L' }), 'TX-2', s => s);
assert.deepStrictEqual([rr[0][18], rr[0][19]], ['OCR', "'L"]);
assert.strictEqual(T.bangunBaris_(T.validasiTransaksi_(dj, ctxSimpan), 'TX-3', s => s)[0][9], 'WEBAPP');

// cocokBarang_: nama persis, alias yang pernah dipetakan admin, atau satu-satunya kandidat mirip
{
  const brg = [{ kode: 'BRG-001', nama: 'Gula Pasir', alias: ['Gula Pasir Lokal'] }, { kode: 'BRG-002', nama: 'Minyak Goreng', alias: [] }];
  assert.strictEqual(O.cocokBarang_('gula pasir lokal', brg), 'BRG-001');
  assert.strictEqual(O.cocokBarang_('Minyak Goreng Kemasan 2L', brg), 'BRG-002');
  assert.strictEqual(O.cocokBarang_('Tepung Terigu', brg), '');
}
// --- urutan penyedia OCR dari Script Properties
{
  const P = O.penyediaOcr_;
  // hanya Gemini, model dari CONFIG lama dipakai bila property kosong
  let r = P({ GEMINI_API_KEY: 'g' }, 'gemini-lama');
  assert.deepStrictEqual(r.daftar.map(p => p.model), ['gemini-lama']);
  assert.deepStrictEqual(r.daftar[0].jeda, [3000, 8000]); // satu penyedia: sabar menunggu
  assert.strictEqual(P({ GEMINI_API_KEY: 'g' }, '').daftar[0].model, 'gemini-3.8-flash');
  // beberapa model Gemini + cadangan; vendor tanpa token dilewati diam-diam (kosong), bukan error
  r = P({ GEMINI_API_KEY: 'g', GEMINI_MODEL: 'a, b', OCR_CADANGAN: 'Claude, mistral, gemini, sumopod',
    CLAUDE_API_KEY: 'c', SUMOPOD_API_KEY: 's' }, 'diabaikan');
  assert.deepStrictEqual(r.daftar.map(p => p.nama + ':' + p.model), ['gemini:a', 'gemini:b', 'claude:claude-haiku-5-5']);
  assert.deepStrictEqual(r.daftar[2].jeda, [2000]); // ada cadangan: cepat pindah
  assert.match(r.kosong.join(), /mistral: MISTRAL_API_KEY belum diisi/);
  assert.match(r.lewati.join(), /sumopod: vendor tidak dikenal, isi SUMOPOD_URL/);
  // vendor baru berformat OpenAI cukup dengan URL + model
  r = P({ OCR_CADANGAN: 'sumopod', SUMOPOD_API_KEY: 's', SUMOPOD_URL: 'https://x/v1/chat/completions', SUMOPOD_MODEL: 'm' }, '');
  assert.deepStrictEqual(r.daftar.map(p => p.jenis + ':' + p.model), ['openai:m']);
  assert.match(r.kosong.join(), /GEMINI_API_KEY belum diisi/);
  assert.match(P({ OCR_CADANGAN: 'mistral', MISTRAL_API_KEY: 'k' }, '').lewati.join(), /isi MISTRAL_MODEL/);
  assert.strictEqual(P({}, '').daftar.length, 0);

  // jalankan: gagal -> penyedia berikutnya; PDF dilewati untuk vendor berformat OpenAI
  const daftar = [{ nama: 'gemini', jenis: 'gemini', model: 'a' }, { nama: 'mistral', jenis: 'openai', model: 'm' }, { nama: 'claude', jenis: 'claude', model: 'h' }];
  const dipanggil = [];
  const panggil = (p) => { dipanggil.push(p.nama); if (p.nama === 'gemini') throw new Error('Layanan Gemini sedang gangguan (kode 503).'); return { ok: p.nama }; };
  let ai = O.jalankanOcr_(daftar, 'application/pdf', 'x', panggil);
  assert.deepStrictEqual(ai.mentah, { ok: 'claude' });
  assert.deepStrictEqual(dipanggil, ['gemini', 'claude']);
  assert.match(O.ringkasOcr_(ai, ['x: isi X_URL']), /^dibaca oleh claude \(h\) \| gagal gemini \(a\): .*503.* \| gagal mistral \(m\): tidak bisa membaca PDF \| dilewati x/);
  ai = O.jalankanOcr_(daftar, 'image/png', 'x', panggil);
  assert.strictEqual(ai.dari.nama, 'mistral');
  // semua gagal: pesan utama Gemini + daftar cadangan
  ai = O.jalankanOcr_(daftar, 'image/png', 'x', () => { throw new Error('sibuk.'); });
  assert.strictEqual(ai.dari, null);
  assert.strictEqual(O.pesanOcrGagal_(ai.gagal), 'sibuk. Cadangan juga gagal: mistral (m), claude (h).');
  assert.match(O.pesanOcrGagal_([]), /input manual/);

  // pesan error vendor & pembacaan jawaban
  const pm = { nama: 'mistral', model: 'm' };
  assert.match(O.pesanGagalVendor_(pm, 401, ''), /MISTRAL_API_KEY ditolak/);
  assert.match(O.pesanGagalVendor_(pm, 404, ''), /"m" tidak tersedia di mistral/);
  assert.match(O.pesanGagalVendor_(pm, 400, '{"error":{"message":"bad"}}'), /kode 400\): bad/);
  assert.deepStrictEqual(O.ambilJson_('Berikut hasilnya:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => O.ambilJson_('tidak ada'), /tidak berbentuk data/);
  assert.deepStrictEqual(O.bacaJawabanClaude_(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"a":2}' }] })), { a: 2 });
  assert.throws(() => O.bacaJawabanClaude_(JSON.stringify({ stop_reason: 'refusal', content: [] })), /menolak/);
  assert.deepStrictEqual(O.bacaJawabanOpenAi_(JSON.stringify({ choices: [{ message: { content: '{"a":3}' } }] })), { a: 3 });
  assert.deepStrictEqual(O.bacaJawabanOpenAi_(JSON.stringify({ choices: [{ message: { content: [{ type: 'text', text: '{"a":4}' }] } }] })), { a: 4 });
}
// --- hitungan OCR harian: isi rusak tidak boleh membuat upload macet
assert.strictEqual(O.hitunganOcr_('{"tgl":"2026-12-08","n":3}', '2026-12-08'), 3);
assert.strictEqual(O.hitunganOcr_('{"tgl":"2026-12-07","n":3}', '2026-12-08'), 0);
assert.strictEqual(O.hitunganOcr_(null, '2026-12-08'), 0);
assert.strictEqual(O.hitunganOcr_('mstrl_tertimpa_token', '2026-12-08'), 0);
assert.strictEqual(O.hitunganOcr_('null', '2026-12-08'), 0);
console.log('OK: semua uji OCR lulus');
