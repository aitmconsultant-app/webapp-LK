/**
 * Upload Dokumen dengan Jenis input BANK: rekening koran dibaca AI, 1 baris mutasi = 1 transaksi (kartu).
 * Tiap baris diberi usulan Tujuan (pencocokan hanya usulan; admin yang memutuskan) dan draft per Tujuan:
 *   jurnal BANK (Kas/bank biasa, Pelunasan piutang/hutang, Pindahan kas↔bank) atau form Register Jual/Beli
 *   (Penjualan/Pembelian baru, cara bayar Bank, barang diisi admin supaya stok, HPP, PPN ikut terhitung).
 * Tidak ada yang ditulis ke sheet transaksi di sini: penyimpanan tetap lewat simpanTransaksi() per kartu.
 */
var REKKOR_SKEMA = (function () {
  const teks = { type: ['string', 'null'] }, angka = { type: ['number', 'null'] };
  return {
    type: 'object',
    properties: {
      bank: teks, no_rekening: teks, nama_pemilik: teks, periode_awal: teks, periode_akhir: teks,
      saldo_awal: angka, saldo_akhir: angka,
      baris: { type: 'array', items: { type: 'object',
        properties: { tanggal: teks, uraian: teks, pihak: teks, masuk: angka, keluar: angka, saldo: angka },
        required: ['tanggal', 'uraian', 'pihak', 'masuk', 'keluar', 'saldo'] } }
    },
    required: ['bank', 'no_rekening', 'nama_pemilik', 'periode_awal', 'periode_akhir', 'saldo_awal', 'saldo_akhir', 'baris']
  };
})();

var REKKOR_PROMPT = [
  'Baca rekening koran (mutasi rekening bank) Indonesia ini dan isi skema JSON.',
  'Aturan:',
  '- Semua angka dalam rupiah sebagai number tanpa pemisah ribuan. Contoh: "1.500.000,50" -> 1500000.5. Perhatikan format angka bank (titik/koma).',
  '- tanggal dalam format YYYY-MM-DD. Bila baris hanya menulis tanggal dan bulan, pakai tahun dari periode rekening koran.',
  '- baris: setiap mutasi, urut seperti di dokumen. masuk = kredit/CR (uang masuk ke rekening), keluar = debet/DB (uang keluar). Isi salah satu, yang lain null.',
  '- Saldo awal, saldo akhir, dan baris total bukan mutasi: jangan dimasukkan ke baris; isi saldo_awal dan saldo_akhir.',
  '- saldo: saldo setelah baris itu bila tertulis, selain itu null.',
  '- pihak: nama pengirim/penerima/lawan transaksi bila tertulis, selain itu null. uraian: keterangan transaksi seperti tertulis, ringkas.',
  '- Jika suatu data tidak terlihat jelas, isi null. Jangan menebak.',
  'Jawab HANYA dengan satu objek JSON, tanpa teks lain, sesuai skema ini:',
  JSON.stringify(REKKOR_SKEMA)
].join('\n');

var TUJUAN_RK = { biasa: 'Kas/bank biasa', tercatat: 'Sudah tercatat', piutang: 'Pelunasan piutang', hutang: 'Pelunasan hutang',
  jual: 'Penjualan baru', beli: 'Pembelian baru', setor: 'Pindahan kas → bank', tarik: 'Pindahan bank → kas' };
var RK_SELISIH_HARI = 3; // tanggal di buku boleh beda sampai 3 hari dengan tanggal mutasi bank (kliring, akhir pekan)

// ---------------------------------------------------------------- fungsi publik

var RK_HAL_PER_PANGGILAN = 5; // PDF lebih dari ini dibaca AI bertahap, 5 halaman per panggilan (tiap panggilan = 1 kuota AI)

/**
 * file = { nama, mime, base64 }. Tiga bentuk panggilan:
 *  - tanpa bagian: PDF sampai 5 halaman (atau jumlah halaman tidak terbaca) dibaca utuh -> hasil lengkap (di bawah).
 *    PDF lebih panjang tidak dibaca: file disimpan, kembalian { file, halaman, potong:[[dari,sampai]], sisaKuota } dan browser
 *    memanggil lagi per bagian.
 *  - bagian { dari, sampai, halaman }: baca halaman itu saja -> { bagian: hasil mentah AI, sisaKuota } (file tidak disimpan lagi).
 * Hasil lengkap: { file, rekening, cekSaldo, akunBank, baris: [usulan per mutasi], sisaKuota } atau { file, error }.
 */
function ocrRekening(sesi, idKlien, file, bagian) {
  const email = wajibAkses(sesi, idKlien);
  const f = bacaFileNota_(file);
  const kuota = kuotaAi_();
  const row = klienRow_(idKlien), ss = bukaKlien_(idKlien);
  if (bagian && bagian.dari) {
    const dari = Number(bagian.dari), sampai = Number(bagian.sampai), total = Number(bagian.halaman);
    if (!(dari >= 1 && sampai >= dari && total >= sampai)) throw new Error('Bagian halaman tidak valid.');
    const ai = jalankanOcr_(kuota.pilihan.daftar, f.mime, Utilities.base64Encode(f.bytes), function (p, mime, b64) { return panggilPenyedia_(p, mime, b64, promptBagianRk_(dari, sampai, total)); });
    catatLog_(ss, email, 'ocr_rekening', 'Nota', '', '', 'halaman ' + dari + '-' + sampai + ': ' + ringkasOcr_(ai, kuota.pilihan.lewati), '');
    if (!ai.dari) return { error: pesanOcrGagal_(ai.gagal), sisaKuota: kuota.maks - pakaiOcr_(kuota.hariIni, 0) };
    return { bagian: ai.mentah, sisaKuota: kuota.maks - pakaiOcr_(kuota.hariIni, 1) };
  }
  const halaman = f.mime === 'application/pdf' ? hitungHalamanPdf_(Utilities.newBlob(f.bytes).getDataAsString('ISO-8859-1')) : 0;
  const potong = potongHalaman_(halaman, RK_HAL_PER_PANGGILAN);
  const sisaAwal = kuota.maks - pakaiOcr_(kuota.hariIni, 0);
  if (potong.length > sisaAwal) {
    throw new Error('Rekening koran ' + halaman + ' halaman dibaca ' + potong.length + ' kali oleh AI, sedangkan sisa kuota AI hari ini ' + sisaAwal + '. Coba lagi besok atau pecah filenya.');
  }
  const infoFile = simpanFileNota_(row, f.bytes, f.mime, kuota.hariIni);
  catatLog_(ss, email, 'upload_nota', 'Nota', '', '', infoFile.nama + ' ' + infoFile.url + ' (rekening koran)', '');
  if (potong.length) return { file: infoFile, halaman: halaman, potong: potong, sisaKuota: sisaAwal };

  const base64 = Utilities.base64Encode(f.bytes);
  const ai = jalankanOcr_(kuota.pilihan.daftar, f.mime, base64, function (p, mime, b64) { return panggilPenyedia_(p, mime, b64, REKKOR_PROMPT); });
  catatLog_(ss, email, 'ocr_rekening', 'Nota', '', '', infoFile.nama + ': ' + ringkasOcr_(ai, kuota.pilihan.lewati), '');
  if (!ai.dari) return { file: infoFile, error: pesanOcrGagal_(ai.gagal), sisaKuota: kuota.maks - pakaiOcr_(kuota.hariIni, 0) };
  return hasilRekening_(ss, normRekening_(ai.mentah), infoFile, kuota.maks - pakaiOcr_(kuota.hariIni, 1));
}

/** Rekening koran bertahap, langkah akhir: hasil mentah tiap bagian (urut halaman) digabung lalu diberi usulan Tujuan seperti biasa. */
function susunRekening(sesi, idKlien, bagian, infoFile, sisaKuota) {
  wajibAkses(sesi, idKlien);
  if (!Array.isArray(bagian) || !bagian.length || bagian.length > 40) throw new Error('Hasil bagian rekening koran tidak valid. Baca ulang file.');
  const rek = normRekening_(gabungRekening_(bagian));
  if (!rek.baris.length) return { file: infoFile, error: 'Tidak ada baris mutasi yang terbaca. Pastikan dokumen ini rekening koran, atau input manual.', sisaKuota: sisaKuota };
  return hasilRekening_(bukaKlien_(idKlien), rek, infoFile, sisaKuota);
}

/** rek (hasil normRekening_) -> jawaban untuk browser: usulan Tujuan per mutasi, cek saldo, akun bank. */
function hasilRekening_(ss, rek, infoFile, sisa) {
  if (!rek.baris.length) return { file: infoFile, error: 'Tidak ada baris mutasi yang terbaca. Pastikan dokumen ini rekening koran, atau input manual.', sisaKuota: sisa };
  const k = konteksRekening_(ss), data = k.data, isi = k.isi, buku = k.buku;
  const akunBank = akunBank_(rek, data.coa);
  const baris = usulRekening_(rek.baris, { coa: data.coa, akunBank: akunBank, tahun: data.tahun, saran: data.saran,
    adaJual: !!ss.getSheetByName('REGISTER_JUAL'), adaBeli: !!ss.getSheetByName('REGISTER_BELI'),
    terpakai: buktiAktif_(isi.BANK, 'BANK', ''), tercatat: buku.tercatat, terbuka: buku.terbuka });
  const namaAkun = (data.coa.filter(function (a) { return a.kode === akunBank.akun; })[0] || {}).nama || '';
  return { file: infoFile, sisaKuota: sisa, cekSaldo: cekSaldo_(rek), baris: baris,
    rekening: { bank: rek.bank, noRekening: rek.no_rekening, pemilik: rek.nama_pemilik, periode: [rek.periode_awal, rek.periode_akhir].filter(Boolean).join(' s.d. ') },
    akunBank: { akun: akunBank.akun, pasti: akunBank.pasti, nama: namaAkun, akunRegister: AKUN.bank } };
}

/** Data klien + isi tab transaksi + buku bank (tercatat/terbuka) yang dipakai usulan Tujuan. */
function konteksRekening_(ss) {
  const data = dataKlien_(ss), tz = ss.getSpreadsheetTimeZone();
  const tglStr = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim(); };
  const isi = {}, bankSet = {};
  Object.keys(LAYOUT).forEach(function (s) { const sh = ss.getSheetByName(s); isi[s] = sh ? bacaIsi_(sh) : []; });
  bankRekening_(data.coa).forEach(function (a) { bankSet[a.kode] = true; });
  return { data: data, isi: isi, buku: bukuRekening_(isi, tglStr, bankSet) };
}

/** Import Excel: beri Tujuan pada bukti BANK di draft (lihat tujuanImport_). Tanpa bukti BANK = tidak membaca sheet apa pun. */
function tujuanImportKlien_(ss, drafts) {
  if (!drafts.some(function (d) { return d.sheet === 'BANK'; })) return drafts;
  const k = konteksRekening_(ss);
  return tujuanImport_(drafts, { coa: k.data.coa, tahun: k.data.tahun, saran: k.data.saran, adaJual: !!ss.getSheetByName('REGISTER_JUAL'),
    adaBeli: !!ss.getSheetByName('REGISTER_BELI'), tercatat: k.buku.tercatat, terbuka: k.buku.terbuka });
}

// ---------------------------------------------------------------- fungsi murni (dites di tests/rekeningKoran.test.js)

/** Jumlah halaman PDF dari isinya (teks ISO-8859-1): /Count terbesar di pohon halaman, atau jumlah objek /Type /Page. 0 = tidak terbaca (PDF terkompres). */
function hitungHalamanPdf_(teks) {
  let maks = 0, m;
  const count = /\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g;
  while ((m = count.exec(teks))) maks = Math.max(maks, Number(m[1] || m[2]));
  const objek = (teks.match(/\/Type\s*\/Page(?![A-Za-z])/g) || []).length;
  return Math.max(maks, objek);
}

/** Jumlah halaman -> daftar [dari, sampai] per panggilan AI; [] bila cukup satu panggilan atau jumlah halaman tidak diketahui. */
function potongHalaman_(halaman, per) {
  const hasil = [];
  if (!(halaman > per)) return hasil;
  for (let d = 1; d <= halaman; d += per) hasil.push([d, Math.min(d + per - 1, halaman)]);
  return hasil;
}

/** Prompt untuk satu bagian halaman: sama dengan REKKOR_PROMPT, hanya membaca halaman yang disebut. */
function promptBagianRk_(dari, sampai, total) {
  return REKKOR_PROMPT.replace('Aturan:', 'Dokumen ini ' + total + ' halaman. Baca HANYA halaman ' + dari + ' sampai ' + sampai + ' dari ' + total +
    '; abaikan halaman lain. Isi saldo_awal hanya bila tertulis di halaman itu, saldo_akhir hanya bila tertulis di halaman itu, selain itu null.\nAturan:');
}

/** Hasil mentah AI per bagian (urut halaman) -> satu hasil mentah: identitas dari yang pertama terisi, saldo awal dari awal, saldo akhir dari akhir. */
function gabungRekening_(bagian) {
  const ada = function (v) { return v != null && String(v).trim() !== ''; };
  const dari = function (list, kunci) { for (let i = 0; i < list.length; i++) if (ada((list[i] || {})[kunci])) return list[i][kunci]; return null; };
  const urut = bagian.map(function (b) { return b || {}; }), balik = urut.slice().reverse();
  return { bank: dari(urut, 'bank'), no_rekening: dari(urut, 'no_rekening'), nama_pemilik: dari(urut, 'nama_pemilik'),
    periode_awal: dari(urut, 'periode_awal'), periode_akhir: dari(balik, 'periode_akhir'),
    saldo_awal: dari(urut, 'saldo_awal'), saldo_akhir: dari(balik, 'saldo_akhir'),
    baris: [].concat.apply([], urut.map(function (b) { return Array.isArray(b.baris) ? b.baris : []; })) };
}

/** Angka teks -> number, baris tanpa nilai mutasi dibuang, tiap baris diberi arah (masuk/keluar) dan nilai positif. */
function normRekening_(h) {
  h = h || {};
  const t = function (v) { return v == null || String(v).trim() === '' ? null : String(v).trim(); };
  const a = function (v) { const n = angkaImport_(v); return typeof n === 'number' && isFinite(n) ? n : null; };
  const baris = [];
  (h.baris || []).forEach(function (b) {
    b = b || {};
    const m = a(b.masuk), k = a(b.keluar);
    const arah = m > 0 ? 'masuk' : k > 0 ? 'keluar' : m < 0 ? 'keluar' : k < 0 ? 'masuk' : '';
    if (!arah) return;
    const nilai = Math.abs(m > 0 ? m : k > 0 ? k : m < 0 ? m : k);
    baris.push({ tanggal: t(b.tanggal), uraian: t(b.uraian) || '', pihak: t(b.pihak), arah: arah, nilai: nilai, saldo: a(b.saldo) });
  });
  return { bank: t(h.bank), no_rekening: t(h.no_rekening), nama_pemilik: t(h.nama_pemilik), periode_awal: t(h.periode_awal),
    periode_akhir: t(h.periode_akhir), saldo_awal: a(h.saldo_awal), saldo_akhir: a(h.saldo_akhir), baris: baris };
}

/** saldo awal + masuk - keluar = saldo akhir (cocok null bila saldo awal/akhir tidak terbaca). loncat = indeks baris yang saldo berjalannya tidak nyambung. */
function cekSaldo_(rek) {
  const r2 = function (n) { return Math.round(n * 100) / 100; };
  let masuk = 0, keluar = 0, prev = rek.saldo_awal;
  const loncat = [];
  rek.baris.forEach(function (b, i) {
    const d = b.arah === 'masuk' ? b.nilai : -b.nilai;
    if (b.arah === 'masuk') masuk += b.nilai; else keluar += b.nilai;
    if (b.saldo != null && prev != null && Math.round((prev + d - b.saldo) * 100)) loncat.push(i);
    prev = b.saldo != null ? b.saldo : prev != null ? prev + d : null;
  });
  masuk = r2(masuk); keluar = r2(keluar);
  const ada = rek.saldo_awal != null && rek.saldo_akhir != null;
  const hitung = rek.saldo_awal != null ? r2(rek.saldo_awal + masuk - keluar) : null;
  return { awal: rek.saldo_awal, masuk: masuk, keluar: keluar, hitung: hitung, akhir: rek.saldo_akhir,
    cocok: ada ? !Math.round((hitung - rek.saldo_akhir) * 100) : null, loncat: loncat };
}

/** Akun bank di COA (Kas & Setara Kas selain kas). */
function bankRekening_(coa) {
  return coa.filter(function (a) { return a.kasBank && a.kode !== AKUN.kas && !/\bkas\b/i.test(a.nama); });
}

/** Akun bank untuk rekening koran: 4 digit akhir no. rekening atau nama bank di nama akun; satu-satunya akun bank = pasti. */
function akunBank_(rek, coa) {
  const calon = bankRekening_(coa);
  if (calon.length === 1) return { akun: calon[0].kode, pasti: true };
  const digit = String(rek.no_rekening || '').replace(/\D/g, '');
  if (digit.length >= 4) {
    const d = calon.filter(function (a) { return a.nama.replace(/\D/g, '').indexOf(digit.slice(-4)) !== -1; });
    if (d.length === 1) return { akun: d[0].kode, pasti: true };
  }
  const umum = { bank: 1, pt: 1, tbk: 1, persero: 1, indonesia: 1, rakyat: 1, negara: 1 };
  const kata = String(rek.bank || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3 && !umum[w]; });
  const n = calon.filter(function (a) { const nm = ' ' + a.nama.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '; return kata.some(function (w) { return nm.indexOf(' ' + w + ' ') !== -1; }); });
  if (n.length === 1) return { akun: n[0].kode, pasti: true };
  return { akun: calon.length ? calon[0].kode : '', pasti: false };
}

/**
 * Dari isi sheet (bacaIsi_ per nama sheet): bukti yang sudah menyentuh rekening bank (tercatat) dan register Kredit (terbuka,
 * calon pelunasan). Batal dan AUTO-* diabaikan (posting register Bank sudah terwakili oleh registernya).
 */
function bukuRekening_(isi, tglStr, bankSet) {
  const tercatat = [], terbuka = [];
  ['KAS', 'BANK', 'JM'].forEach(function (s) {
    const per = {}, urut = [];
    (isi[s] || []).forEach(function (r) {
      const no = String(r[2] || '').trim();
      if (!no || /^AUTO-/i.test(no) || String(r[8]).trim().toLowerCase() === 'batal') return;
      if (!per[no]) { per[no] = { tanggal: tglStr(r[1]), masuk: 0, keluar: 0 }; urut.push(no); }
      if (bankSet[String(r[3]).trim()]) { per[no].masuk += Number(r[6]) || 0; per[no].keluar += Number(r[7]) || 0; }
    });
    urut.forEach(function (no) {
      const p = per[no];
      ['masuk', 'keluar'].forEach(function (arah) {
        if (p[arah] > 0) tercatat.push({ ref: s + ' ' + no, arah: arah, nilai: Math.round(p[arah] * 100) / 100, nilaiBersih: Math.round(p[arah] * 100) / 100, tanggal: p.tanggal });
      });
    });
  });
  [['REGISTER_BELI', 'keluar', { pihak: 3, qty: 7, harga: 8, ppn: 10, pph22: 11, cara: 13, status: 14 }],
    ['REGISTER_JUAL', 'masuk', { pihak: 4, qty: 8, harga: 9, ppn: 11, pph22: 12, cara: 16, status: 17 }]].forEach(function (x) {
    const s = x[0], k = x[2], per = {}, urut = [];
    (isi[s] || []).forEach(function (r) {
      const no = String(r[2] || '').trim();
      if (!no || String(r[k.status]).trim().toLowerCase() === 'batal') return;
      if (!per[no]) { per[no] = { tanggal: tglStr(r[1]), pihak: String(r[k.pihak] || '').trim(), cara: String(r[k.cara] || '').trim(), total: 0, pph22: 0 }; urut.push(no); }
      per[no].total += (Number(r[k.qty]) || 0) * (Number(r[k.harga]) || 0) + (Number(r[k.ppn]) || 0);
      per[no].pph22 += Number(r[k.pph22]) || 0;
    });
    urut.forEach(function (no) {
      const p = per[no], total = Math.round(p.total * 100) / 100;
      // PPh 22: penjualan dipotong pembeli (diterima lebih kecil), pembelian dipungut penjual (dibayar lebih besar)
      const bersih = Math.round((x[1] === 'masuk' ? p.total - p.pph22 : p.total + p.pph22) * 100) / 100;
      const e = { ref: LAYOUT[s].label + ' ' + no, sheet: s, arah: x[1], nilai: total, nilaiBersih: bersih, tanggal: p.tanggal, pihak: p.pihak };
      if (p.cara === 'Bank') tercatat.push(e); else if (p.cara === 'Kredit') terbuka.push(e);
    });
  });
  return { tercatat: tercatat, terbuka: terbuka };
}

/**
 * Usulan per baris mutasi. ctx: { coa, akunBank:{akun,pasti}, tahun, saran (dataKlien_), adaJual, adaBeli,
 * terpakai: {NO_BUKTI: true} di BANK, tercatat, terbuka (bukuRekening_) }.
 * Kembalian per baris: { tanggal, uraian, pihak, arah, nilai, tujuan, ref, pilihan:[tujuan], opsi:{tujuan: draft}, catatan:[teks] }.
 */
function usulRekening_(baris, ctx) {
  const terpakai = Object.assign({}, ctx.terpakai), pakai = {};
  const hari = function (s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null; };
  const sama = function (a, b) { return !Math.round((a - b) * 100); };
  return baris.map(function (b) {
    const h = hari(b.tanggal), out = { tanggal: b.tanggal || '', uraian: b.uraian, pihak: b.pihak || '', arah: b.arah, nilai: b.nilai, ref: '', catatan: [] };
    const cari = function (list, cocok) {
      for (let i = 0; i < list.length; i++) if (!pakai[list[i].ref] && cocok(list[i])) { pakai[list[i].ref] = true; return list[i]; }
      return null;
    };
    const t = cari(ctx.tercatat || [], function (x) {
      return x.arah === b.arah && (sama(x.nilai, b.nilai) || sama(x.nilaiBersih, b.nilai)) && h != null && hari(x.tanggal) != null && Math.abs(hari(x.tanggal) - h) <= RK_SELISIH_HARI;
    });
    const teks = (b.uraian + ' ' + (b.pihak || '')).toLowerCase();
    let p = null;
    if (t) { out.tujuan = TUJUAN_RK.tercatat; out.ref = t.ref; }
    else if (b.arah === 'masuk' && /setor(an)?\s*(tunai|kas)|cash\s*dep/.test(teks)) out.tujuan = TUJUAN_RK.setor;
    else if (b.arah === 'keluar' && /tarik(an)?\s*tunai|penarikan\s*tunai|tarik\s*atm|atm\s*withdraw/.test(teks)) out.tujuan = TUJUAN_RK.tarik;
    else if ((p = cari(ctx.terbuka || [], function (x) {
      return x.arah === b.arah && (sama(x.nilai, b.nilai) || sama(x.nilaiBersih, b.nilai)) && (h == null || hari(x.tanggal) == null || hari(x.tanggal) <= h);
    }))) { out.tujuan = b.arah === 'masuk' ? TUJUAN_RK.piutang : TUJUAN_RK.hutang; out.ref = p.ref; if (!out.pihak) out.pihak = p.pihak; }
    else out.tujuan = TUJUAN_RK.biasa;

    const masuk = b.arah === 'masuk';
    out.pilihan = [TUJUAN_RK.biasa, TUJUAN_RK.tercatat, masuk ? TUJUAN_RK.piutang : TUJUAN_RK.hutang]
      .concat((masuk ? ctx.adaJual : ctx.adaBeli) ? [masuk ? TUJUAN_RK.jual : TUJUAN_RK.beli] : [])
      .concat([masuk ? TUJUAN_RK.setor : TUJUAN_RK.tarik]);

    const raguTgl = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.tanggal || '') || h == null) { raguTgl.push('tanggal'); out.catatan.push('Tanggal tidak terbaca.'); }
    else if (ctx.tahun && +b.tanggal.slice(0, 4) !== ctx.tahun) { raguTgl.push('tanggal'); out.catatan.push('Tanggal ' + b.tanggal + ' di luar tahun buku ' + ctx.tahun + '.'); }
    let n = 1, no;
    const mmdd = /^\d{4}-\d{2}-\d{2}$/.test(b.tanggal || '') ? b.tanggal.slice(5, 7) + b.tanggal.slice(8, 10) : '0000';
    do { no = 'RK-' + mmdd + '-' + (n < 10 ? '0' : '') + n; n++; } while (terpakai[no]);
    terpakai[no] = true;
    out.opsi = {};
    out.pilihan.forEach(function (tj) { out.opsi[tj] = draftRekening_(out, tj, no, raguTgl, ctx); });
    return out;
  });
}

/** Draft satu tujuan: jurnal BANK (bentuk sama dengan data simpanTransaksi), atau form Register untuk penjualan/pembelian baru. */
function draftRekening_(b, tujuan, noBukti, raguTgl, ctx) {
  const aktif = {};
  ctx.coa.forEach(function (a) { aktif[a.kode] = a; });
  const rp = Number(b.nilai).toLocaleString('id-ID');
  if (tujuan === TUJUAN_RK.jual || tujuan === TUJUAN_RK.beli) {
    const jual = tujuan === TUJUAN_RK.jual;
    const r = { sheet: jual ? 'REGISTER_JUAL' : 'REGISTER_BELI', tanggal: b.tanggal, noBukti: '', pihak: b.pihak, caraBayar: 'Bank',
      baris: [{ kodeBarang: '', namaOcr: '', qty: '', harga: '', ppn: '', pph22: '' }],
      ragu: raguTgl.concat(['noBukti'], b.pihak ? [] : ['pihak'], ['baris.0.kodeBarang', 'baris.0.qty', 'baris.0.harga']),
      catatanDiskon: 'Nilai di rekening koran ' + rp + '. Lengkapi barang, qty, harga, dan PPN sampai totalnya sama.' +
        (ctx.akunBank.akun && ctx.akunBank.akun !== AKUN.bank ? ' Proses memposting cara bayar Bank ke akun ' + AKUN.bank + '.' : '') };
    if (jual) { r.noFaktur = ''; r.noBukpot = ''; r.tglBukpot = ''; }
    return r;
  }
  let lawan = '', yakin = true, dari = '';
  const masuk = b.arah === 'masuk';
  if (tujuan === TUJUAN_RK.piutang) lawan = AKUN.piutang;
  else if (tujuan === TUJUAN_RK.hutang) lawan = AKUN.utang;
  else if (tujuan === TUJUAN_RK.setor || tujuan === TUJUAN_RK.tarik) lawan = AKUN.kas;
  else { const s = saranLawanRk_(b, ctx, aktif); lawan = s.akun; yakin = s.yakin; dari = s.dari; }
  if (!aktif[lawan]) { lawan = ''; yakin = false; }
  const bank = { akun: ctx.akunBank.akun, debet: masuk ? b.nilai : '', kredit: masuk ? '' : b.nilai };
  const lw = { akun: lawan, debet: masuk ? '' : b.nilai, kredit: masuk ? b.nilai : '' };
  const baris = masuk ? [bank, lw] : [lw, bank];
  const ragu = raguTgl.slice();
  if (!ctx.akunBank.pasti || !bank.akun) ragu.push('baris.' + (masuk ? 0 : 1) + '.akun');
  if (!yakin) ragu.push('baris.' + (masuk ? 1 : 0) + '.akun');
  const uraian = (b.uraian || tujuan) + (b.pihak && b.uraian.toLowerCase().indexOf(b.pihak.toLowerCase()) === -1 ? ' - ' + b.pihak : '');
  return { sheet: 'BANK', tanggal: b.tanggal, noBukti: noBukti, pihak: b.pihak, uraian: uraian.length > 150 ? uraian.slice(0, 147) + '...' : uraian,
    catatan: 'Rekening koran', baris: baris, ragu: ragu, saranAkun: dari };
}

/** Akun lawan "Kas/bank biasa": riwayat pihak (yakin), lalu kata kunci di uraian (tetap ditandai kuning). */
function saranLawanRk_(b, ctx, aktif) {
  const masuk = b.arah === 'masuk', sisi = masuk ? 'K' : 'D';
  const bukan = function (k) { return !aktif[k] || aktif[k].kasBank; };
  const kunci = String(b.pihak || '').toLowerCase();
  const sumber = kunci ? ['BANK', 'KAS', 'JM'].map(function (s) { return ((ctx.saran || {})[s] || {})[kunci]; }).filter(Boolean) : [];
  for (let i = 0; i < sumber.length; i++) {
    const x = sumber[i].baris.filter(function (y) { return y.sisi === sisi && !bukan(y.akun); })[0];
    if (x) return { akun: x.akun, yakin: true, dari: 'Bukti terakhir ' + sumber[i].pihak + ' (' + sumber[i].noBukti + ')' };
  }
  const u = String(b.uraian || '').toLowerCase();
  const pola = masuk ? [[/bunga|jasa\s*giro/, /pendapatan bunga|jasa giro/]]
    : [[/pajak|pph/, /pajak|pph/], [/adm|administrasi|biaya\s*bank|provisi|materai/, /administrasi|biaya bank/], [/bunga/, /beban bunga/]];
  for (let i = 0; i < pola.length; i++) {
    if (!pola[i][0].test(u)) continue;
    const a = ctx.coa.filter(function (c) { return !bukan(c.kode) && pola[i][1].test(c.nama.toLowerCase()); })[0];
    if (a) return { akun: a.kode, yakin: false, dari: 'Kata kunci pada uraian' };
  }
  const kata = u.split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 4; });
  const c = ctx.coa.filter(function (x) {
    return !bukan(x.kode) && x.kode !== AKUN.piutang && x.kode !== AKUN.utang && kata.some(function (w) { return x.nama.toLowerCase().indexOf(w) !== -1; });
  })[0];
  return c ? { akun: c.kode, yakin: false, dari: 'Kata kunci pada uraian' } : { akun: '', yakin: false, dari: '' };
}

/**
 * Import Excel: bukti BANK dua baris (satu akun bank, satu akun lawan) diberi Tujuan seperti rekening koran.
 * Tujuan awal = isi file (Kas/bank biasa) atau Sudah tercatat bila nilai & tanggalnya sudah ada di buku; usulan lain hanya jadi
 * petunjuk (d.usul). d.opsi[tujuan] = draft pengganti (nomor bukti, uraian, catatan, pihak tetap dari file). ctx seperti usulRekening_
 * tanpa akunBank (dicari per bukti). shortcut: opsi hanya untuk 300 bukti pertama, supaya jawaban bacaImport tetap kecil.
 */
function tujuanImport_(drafts, ctx) {
  const bank = {};
  bankRekening_(ctx.coa).forEach(function (a) { bank[a.kode] = true; });
  const kode = function (a) { return String(a || '').trim().split(/\s/)[0]; };
  const calon = {}; // akun bank -> [{ i, b }]
  let n = 0;
  drafts.forEach(function (d, i) {
    if (d.sheet !== 'BANK' || (d.baris || []).length !== 2 || n >= 300) return;
    const x = d.baris.map(function (b) { return { akun: kode(b.akun), debet: Number(b.debet) || 0, kredit: Number(b.kredit) || 0 }; });
    const ib = x.findIndex(function (b) { return bank[b.akun]; });
    if (ib === -1 || bank[x[1 - ib].akun] || !x[1 - ib].akun) return;
    const masuk = x[ib].debet > 0 && !x[ib].kredit, keluar = x[ib].kredit > 0 && !x[ib].debet;
    if (!masuk && !keluar) return;
    n++;
    (calon[x[ib].akun] = calon[x[ib].akun] || []).push({ i: i, b: { tanggal: d.tanggal, uraian: d.uraian || '', pihak: d.pihak || '',
      arah: masuk ? 'masuk' : 'keluar', nilai: masuk ? x[ib].debet : x[ib].kredit } });
  });
  const hasil = drafts.slice();
  Object.keys(calon).forEach(function (akun) {
    const usul = usulRekening_(calon[akun].map(function (c) { return c.b; }), Object.assign({}, ctx, { akunBank: { akun: akun, pasti: true }, terpakai: {} }));
    usul.forEach(function (u, k) {
      const i = calon[akun][k].i, d = Object.assign({}, drafts[i]);
      d.tujuan = u.tujuan === TUJUAN_RK.tercatat ? TUJUAN_RK.tercatat : TUJUAN_RK.biasa;
      d.ref = u.tujuan === TUJUAN_RK.tercatat ? u.ref : '';
      if (d.ref && !d.error) d.error = 'Sudah tercatat di ' + d.ref + ' (nilai & tanggal sama), jadi tidak disimpan lagi. Ganti Tujuan bila ternyata belum tercatat.';
      d.usul = d.tujuan === TUJUAN_RK.biasa && u.tujuan !== TUJUAN_RK.biasa ? u.tujuan + (u.ref ? ' (' + u.ref + ')' : '') : '';
      d.pilihan = u.pilihan;
      d.opsi = {};
      u.pilihan.forEach(function (tj) {
        if (tj === TUJUAN_RK.biasa || tj === TUJUAN_RK.tercatat) return;
        const o = Object.assign({}, u.opsi[tj], { noBukti: d.noBukti, tanggal: d.tanggal, pihak: d.pihak || u.opsi[tj].pihak || '' });
        delete o.ragu; delete o.saranAkun;
        if (o.sheet === 'BANK') { o.uraian = d.uraian || o.uraian; o.catatan = d.catatan || ''; }
        d.opsi[tj] = o;
      });
      hasil[i] = d;
    });
  });
  return hasil;
}

if (typeof module !== 'undefined') {
  module.exports = { normRekening_: normRekening_, cekSaldo_: cekSaldo_, akunBank_: akunBank_, bankRekening_: bankRekening_,
    bukuRekening_: bukuRekening_, hitungHalamanPdf_: hitungHalamanPdf_, potongHalaman_: potongHalaman_, promptBagianRk_: promptBagianRk_, gabungRekening_: gabungRekening_, usulRekening_: usulRekening_, tujuanImport_: tujuanImport_, draftRekening_: draftRekening_, saranLawanRk_: saranLawanRk_,
    TUJUAN_RK: TUJUAN_RK, REKKOR_SKEMA: REKKOR_SKEMA };
}
