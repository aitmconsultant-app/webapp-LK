/**
 * Keamanan & pengguna.
 * Tahap 1.3: wajibPemilik() - hanya OWNER_EMAIL (CONFIG MASTER_ADMIN). Dipakai fungsi pemeliharaan yang dijalankan dari editor.
 * Tahap 2.1: WebApp berjalan "sebagai saya" (pemilik). Di Gmail gratis Google tidak memberi email staf, jadi staf masuk
 *   dengan email + PIN yang dibuat Super Admin di Kelola User. Hasil login = token sesi (CacheService, 6 jam) yang dikirim
 *   browser di setiap pemanggilan. Staf tidak pernah diberi akses Drive ke file klien.
 *   Pemilik dikenali langsung dari akun Google-nya (tanpa PIN) dan selalu Super Admin, supaya tidak pernah terkunci di luar.
 */
var ROLE_VALID = ['Super Admin', 'Staff'];
var STATUS_USER_VALID = ['Aktif', 'Nonaktif'];
// Klien_Diizinkan: "ID@yyyy-MM" dipisah koma (bulan mulai ditugaskan; ID tanpa @ = data lama). Wajib_Ganti_PIN: TRUE setelah
//   PIN dibuat/direset Super Admin, sampai user menggantinya sendiri. Kolom baru selalu ditambah di ujung kanan.
var HEADER_USERS = ['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan', 'PIN_Hash', 'Gagal_Login', 'Terkunci_Sampai', 'Wajib_Ganti_PIN',
  'No_HP', 'Masuk_Terakhir', 'PIN_Diganti', 'Edit_Master_COA', 'Edit_Master_COA_Diubah'];
var NAMA_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// RIWAYAT_PIC: satu baris per masa tugas (klien x PIC). Selesai kosong = masih memegang.
var HEADER_RIWAYAT = ['ID_Klien', 'Email_PIC', 'Mulai', 'Selesai', 'Oleh'];
var SESI_DETIK = 21600;       // 6 jam (batas maksimum CacheService)
var CACHE_DETIK = 300;        // 5 menit: email pemilik & daftar KLIEN di cache (perubahan manual di sheet terbaca paling lambat 5 menit)
var MAKS_GAGAL = 5;           // salah PIN berturut-turut sebelum dikunci
var KUNCI_MENIT = 15;
var PESAN_SALAH = 'Email atau PIN salah.';

function wajibPemilik() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  // Email kosong = Google tidak memberi tahu siapa penggunanya -> tolak (fail-closed).
  if (!email) throw new Error('Akses ditolak: identitas pengguna tidak diketahui.');

  const masterAdminId = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!masterAdminId) {
    // Sebelum setupAwal(): CONFIG belum ada, jadi hanya akun pemilik skrip (effective user) yang lolos.
    if (email !== String(Session.getEffectiveUser().getEmail()).trim().toLowerCase()) {
      throw new Error('Akses ditolak.');
    }
    return email;
  }
  if (email !== emailPemilik_(SpreadsheetApp.openById(masterAdminId))) throw new Error('Akses ditolak.');
  return email;
}

/** Pengguna aktif dengan role tertentu. Mengembalikan email (untuk _LOG). */
function wajibRole(sesi, role) {
  const u = wajibAktif_(sesi);
  if (u.role !== role) throw new Error('Akses ditolak: hanya ' + role + ' yang boleh melakukan ini.');
  return u.email;
}

/** Pengguna aktif yang diizinkan membuka klien ini (Super Admin: semua klien). Mengembalikan email. */
function wajibAkses(sesi, idKlien) {
  const u = wajibAktif_(sesi);
  if (!bolehKlien_(u, idKlien)) throw new Error('Akses ditolak: Anda tidak diizinkan membuka klien ini.');
  return u.email;
}

/** Status dibaca ulang dari USERS di setiap pemanggilan, jadi user yang dinonaktifkan langsung tertolak. */
function wajibAktif_(sesi) {
  const cache = CacheService.getScriptCache();
  let ma = null, pemilik = cache.get('pemilik');
  if (!pemilik) { ma = masterAdmin_(); pemilik = emailPemilik_(ma); cache.put('pemilik', pemilik, CACHE_DETIK); }
  if (String(Session.getActiveUser().getEmail() || '').trim().toLowerCase() === pemilik) {
    return { email: pemilik, nama: 'Pemilik', role: 'Super Admin', status: 'Aktif', klien: [], pemilik: true };
  }
  const email = sesi ? cache.get('sesi:' + sesi) : null;
  if (!email) throw new Error('Sesi berakhir. Silakan masuk lagi dengan email dan PIN.');
  const u = cariUser_((ma || masterAdmin_()).getSheetByName('USERS').getDataRange().getValues(), email);
  if (!u || u.status !== 'Aktif') { cache.remove('sesi:' + sesi); throw new Error('Akses ditolak: akun Anda tidak aktif.'); }
  cache.put('sesi:' + sesi, email, SESI_DETIK); // sesi diperpanjang selama dipakai
  return u;
}

function masterAdmin_() {
  const id = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!id) throw new Error('Sistem belum disiapkan. Jalankan setupAwal() terlebih dahulu.');
  return SpreadsheetApp.openById(id);
}

function emailPemilik_(ma) {
  const baris = ma.getSheetByName('CONFIG').getDataRange().getValues()
    .filter(function (r) { return String(r[0]).trim() === 'OWNER_EMAIL'; })[0];
  const owner = baris ? String(baris[1]).trim().toLowerCase() : '';
  if (!owner) throw new Error('OWNER_EMAIL belum diisi di sheet CONFIG MASTER_ADMIN.');
  return owner;
}

// ---------------------------------------------------------------- login / sesi (dipanggil dari WebApp tanpa sesi)

/** PIN dari Super Admin harus diganti dulu: belum ada sesi, browser menampilkan form ganti PIN. */
function login(email, pin) {
  const u = periksaPin_(email, pin, function (sh, ma, u) { sh.getRange(u.baris, 11).setValue(new Date()); });
  if (u.gantiPin) return { gantiPin: true, email: u.email };
  return sesiBaru_(u);
}

/** User mengganti PIN sendiri (wajib setelah PIN dibuat/direset). PIN lama diperiksa dengan aturan kunci yang sama. */
function gantiPin(email, pinLama, pinBaru) {
  pinBaru = String(pinBaru || '').trim();
  const salah = validasiPinBaru_(String(pinLama || '').trim(), pinBaru);
  if (salah) throw new Error(salah);
  const u = periksaPin_(email, pinLama, function (sh, ma, u) {
    sh.getRange(u.baris, 6, 1, 4).setValues([[hashPin_(pinBaru), 0, '', '']]);
    sh.getRange(u.baris, 11, 1, 2).setValues([[new Date(), new Date()]]); // masuk terakhir, PIN terakhir diganti
    ma.getSheetByName('_LOG').appendRow([new Date(), u.email, 'gantiPin', u.email, '', '', 'PIN diganti oleh user']);
  });
  return sesiBaru_(u);
}

/** Cek email + PIN (hitungan salah & kunci ditulis ke USERS). Berhasil: jalankan sesudah() di dalam kunci, kembalikan user. */
function periksaPin_(email, pin, sesudah) {
  email = String(email || '').trim().toLowerCase();
  pin = String(pin || '').trim();
  if (!email || !/^\d{6}$/.test(pin)) throw new Error(PESAN_SALAH);
  const ma = masterAdmin_();
  const sh = usersSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  let hasil, u;
  try {
    const rows = sh.getDataRange().getValues();
    u = cariUser_(rows, email);
    hasil = nilaiLogin_(u, !!u && cocokPin_(pin, u.pinHash), Date.now());
    if (u && hasil.ubah) {
      sh.getRange(u.baris, 7, 1, 2).setValues([[hasil.gagal, hasil.kunciSampai ? new Date(hasil.kunciSampai) : '']]);
      if (hasil.kunciSampai) ma.getSheetByName('_LOG').appendRow([new Date(), email, 'login dikunci', email, '', '', MAKS_GAGAL + 'x PIN salah']);
    }
    if (hasil.ok && sesudah) { sesudah(sh, ma, u); SpreadsheetApp.flush(); }
  } finally {
    lock.releaseLock();
  }
  if (!hasil.ok) throw new Error(hasil.pesan);
  return u;
}

// ---------------------------------------------------------------- Lupa PIN (tanpa sesi)

var RESET_DETIK = 1800;       // kode reset berlaku 30 menit
var RESET_JEDA_DETIK = 300;   // satu email per 5 menit per alamat (menahan spam & kuota MailApp)
var RESET_MAKS_COBA = 5;

/**
 * Kirim kode 6 digit ke email user aktif. Jawaban selalu sama walau email tidak terdaftar, supaya email terdaftar
 * tidak bisa ditebak. Kode disimpan sebagai hash di CacheService (bukan di sheet).
 */
function mintaResetPin(email) {
  email = String(email || '').trim().toLowerCase();
  const jawab = { pesan: 'Jika email terdaftar dan aktif, kode untuk membuat PIN baru sudah dikirim. Cek kotak masuk atau folder spam. Kode berlaku 30 menit.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Isi email yang benar.');
  const cache = CacheService.getScriptCache();
  if (cache.get('lupaJeda:' + email)) return jawab;
  cache.put('lupaJeda:' + email, '1', RESET_JEDA_DETIK);
  const ma = masterAdmin_();
  const u = cariUser_(usersSheet_(ma).getDataRange().getValues(), email);
  if (!u || u.status !== 'Aktif') return jawab;
  const kode = buatPin_();
  cache.put('lupa:' + email, JSON.stringify({ hash: hashPin_(kode), sampai: Date.now() + RESET_DETIK * 1000, coba: 0 }), RESET_DETIK);
  MailApp.sendEmail({ to: u.email, name: 'WebApp LK', subject: 'Kode membuat PIN baru WebApp LK',
    body: 'Kode untuk membuat PIN baru WebApp LK: ' + kode + '\n\nKode berlaku 30 menit dan hanya bisa dipakai sekali. ' +
      'Masukkan di halaman Masuk > Lupa PIN.\n\nJika Anda tidak meminta kode ini, abaikan email ini; PIN Anda tidak berubah.' });
  ma.getSheetByName('_LOG').appendRow([new Date(), u.email, 'mintaResetPin', u.email, '', '', 'Kode reset PIN dikirim ke email']);
  return jawab;
}

/** Kode dari email + PIN baru -> PIN diganti, hitungan salah & kunci dibuka, langsung masuk. */
function resetPinDenganKode(email, kode, pinBaru) {
  email = String(email || '').trim().toLowerCase();
  kode = String(kode || '').trim();
  pinBaru = String(pinBaru || '').trim();
  const salah = validasiPinBaru_('', pinBaru);
  if (salah) throw new Error(salah);
  const cache = CacheService.getScriptCache(), kunciCache = 'lupa:' + email;
  const simpan = cache.get(kunciCache), entri = simpan ? JSON.parse(simpan) : null;
  const h = nilaiKodeReset_(entri, !!entri && /^\d{6}$/.test(kode) && cocokPin_(kode, entri.hash), Date.now());
  if (h.hapus) cache.remove(kunciCache);
  else cache.put(kunciCache, JSON.stringify(h.entri), Math.max(1, Math.floor((h.entri.sampai - Date.now()) / 1000)));
  if (!h.ok) throw new Error(h.pesan);
  const ma = masterAdmin_(), sh = usersSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  let u;
  try {
    u = cariUser_(sh.getDataRange().getValues(), email);
    if (!u || u.status !== 'Aktif') throw new Error('User tidak aktif. Hubungi Super Admin.');
    sh.getRange(u.baris, 6, 1, 4).setValues([[hashPin_(pinBaru), 0, '', '']]);
    sh.getRange(u.baris, 11, 1, 2).setValues([[new Date(), new Date()]]);
    ma.getSheetByName('_LOG').appendRow([new Date(), u.email, 'resetPinEmail', u.email, '', '', 'PIN baru dibuat lewat Lupa PIN (kode email)']);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return sesiBaru_(u);
}

/** Jalankan sekali dari editor Apps Script untuk memberi izin kirim email (dipakai Lupa PIN). Hanya membaca sisa kuota. */
function izinkanEmailLupaPin() {
  return 'Izin email aktif. Sisa kuota email hari ini: ' + MailApp.getRemainingDailyQuota();
}

function sesiBaru_(u) {
  const sesi = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('sesi:' + sesi, u.email, SESI_DETIK);
  return { sesi: sesi, email: u.email, nama: u.nama, role: u.role, pemilik: false, menu: menuUntuk_(u.role, u.editCoa) };
}

/** Saat halaman dibuka: pulihkan sesi (atau kenali pemilik). Gagal = tampilkan form masuk. */
function sesiSaya(sesi) {
  const u = wajibAktif_(sesi);
  return { sesi: u.pemilik ? '' : sesi, email: u.email, nama: u.nama, role: u.role, pemilik: !!u.pemilik, menu: menuUntuk_(u.role, u.editCoa) };
}

function logout(sesi) {
  if (sesi) CacheService.getScriptCache().remove('sesi:' + sesi);
}

// ---------------------------------------------------------------- Kelola User (Super Admin)

function daftarUser(sesi) {
  wajibRole(sesi, 'Super Admin');
  const ma = masterAdmin_();
  const pemilik = emailPemilik_(ma);
  return {
    users: usersSheet_(ma).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return cariUser_([[], r], String(r[0])); })
      .filter(function (u) { return u.email !== pemilik; })
      .map(function (u) { return { email: u.email, nama: u.nama, role: u.role, status: u.status, klien: u.klien, sejak: u.sejak,
        terkunci: !!u.kunciSampai && u.kunciSampai > Date.now(), gantiPin: u.gantiPin }; }),
    klien: klienRows_().filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return { id: String(r[0]), nama: String(r[1]).replace(/^'/, ''), tahun: String(r[4]) }; }),
    riwayat: riwayatSheet_(ma).getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return { id: String(r[0]), email: String(r[1]).trim().toLowerCase(), mulai: tgl_(r[2]), selesai: tgl_(r[3]), oleh: String(r[4]),
        masa: masaTugas_(r[2], r[3], new Date()) }; })
  };
}

// ---------------------------------------------------------------- Profil Saya (semua user)

/** Profil user yang masuk. Staff: klien yang dipegang + riwayat PIC klien itu (nama PIC saja, tanpa email). */
function profilSaya(sesi) {
  const u = wajibAktif_(sesi);
  const tz = Session.getScriptTimeZone();
  const jam = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'dd/MM/yyyy HH.mm') : ''; };
  const hasil = { nama: u.nama, email: u.email, role: u.role, pemilik: !!u.pemilik, hp: u.hp || '',
    masuk: jam(u.masuk), pinDiganti: tgl_(u.pinDiganti), klien: [] };
  if (u.role !== 'Staff' || !u.klien.length) return hasil;
  const ma = masterAdmin_(), nama = {};
  usersSheet_(ma).getDataRange().getValues().slice(1).forEach(function (r) { nama[String(r[0]).trim().toLowerCase()] = String(r[1]).replace(/^'/, ''); });
  const riwayat = riwayatSheet_(ma).getDataRange().getValues().slice(1);
  const kini = new Date();
  klienRows_().forEach(function (r) {
    const id = String(r[0]);
    if (u.klien.indexOf(id) === -1) return;
    const p = String(u.sejak[id] || '').split('-');
    hasil.klien.push({ id: id, nama: String(r[1]).replace(/^'/, ''), jenis: String(r[3]), tahun: String(r[4]),
      sejak: p.length === 2 ? NAMA_BLN[+p[1] - 1] + ' ' + p[0] : '—',
      riwayat: riwayat.filter(function (x) { return String(x[0]) === id; }).map(function (x) {
        return Object.assign({ pic: nama[String(x[1]).trim().toLowerCase()] || 'User terhapus' }, masaTugas_(x[2], x[3], kini));
      }) });
  });
  return hasil;
}

/** User mengubah nama dan No. HP sendiri. Email tidak bisa diubah (dipakai untuk masuk). Pemilik tidak punya baris USERS. */
function simpanProfilSaya(sesi, data) {
  const u = wajibAktif_(sesi);
  if (u.pemilik) throw new Error('Profil pemilik tidak disimpan di daftar user, jadi tidak bisa diubah di sini.');
  const v = validasiProfilSaya_(data);
  return ubahUser_(u.email, u.email, 'simpanProfilSaya', function (sh, x) {
    sh.getRange(x.baris, 2).setValue(teksAman_(v.nama));
    sh.getRange(x.baris, 10).setValue(v.hp ? "'" + v.hp : ''); // ' supaya 0 di depan tidak hilang
    return { lama: { nama: x.nama, hp: x.hp }, baru: v, alasan: 'Profil diubah oleh user sendiri' };
  });
}

/** Daftarkan email baru (status Aktif) dan buat PIN. PIN hanya ditampilkan sekali ke Super Admin. */
function tambahUser(sesi, data) {
  const oleh = wajibRole(sesi, 'Super Admin');
  data = data || {};
  const email = validasiEmail_(data.email);
  const nama = String(data.nama || '').trim().replace(/\s+/g, ' ');
  if (!nama) throw new Error('Nama wajib diisi.');
  if (nama.length > 100) throw new Error('Nama maksimal 100 karakter.');
  const ma = masterAdmin_();
  if (email === emailPemilik_(ma)) throw new Error('Pemilik sudah otomatis Super Admin, tidak perlu didaftarkan.');
  const baru = validasiUser_(Object.assign({}, data, { status: 'Aktif' }), idKlienSemua_());
  const sh = usersSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    if (cariUser_(rows, email)) throw new Error('Email ' + email + ' sudah terdaftar.');
    cekBentrok_(rows, email, baru.klien);
    const pin = buatPin_();
    sh.appendRow([email, teksAman_(nama), baru.role, 'Aktif', teksKlien_(baru.klien, {}, bulanIni_()), hashPin_(pin), 0, '', true]);
    catatRiwayat_(ma, email, [], {}, baru.klien, oleh);
    ma.getSheetByName('_LOG').appendRow([new Date(), oleh, 'tambahUser', email, '',
      JSON.stringify({ role: baru.role, klien: baru.klien }), 'User baru didaftarkan, PIN dibuat']);
    SpreadsheetApp.flush();
    return { email: email, pin: pin };
  } finally {
    lock.releaseLock();
  }
}

/** Ubah role, status (Aktif/Nonaktif), dan klien yang diizinkan. Data klien tidak tersentuh. */
function simpanUser(sesi, emailUser, data) {
  const oleh = wajibRole(sesi, 'Super Admin');
  const baru = validasiUser_(data, idKlienSemua_());
  return ubahUser_(oleh, emailUser, 'simpanUser', function (sh, u, rows, ma) {
    cekBentrok_(rows, u.email, baru.klien);
    sh.getRange(u.baris, 3, 1, 3).setValues([[baru.role, baru.status, teksKlien_(baru.klien, u.sejak, bulanIni_())]]);
    if (baru.nama && baru.nama !== u.nama) sh.getRange(u.baris, 2).setValue(teksAman_(baru.nama)); // kosong = nama tidak diubah
    catatRiwayat_(ma, u.email, u.klien, u.sejak, baru.klien, oleh);
    return { lama: { nama: u.nama, role: u.role, status: u.status, klien: u.klien }, baru: baru, alasan: 'Nama/role/status/klien diubah' };
  });
}

/** PIN baru (misal staf lupa PIN atau terkunci). Kunci & hitungan salah ikut direset. */
function resetPin(sesi, emailUser) {
  const oleh = wajibRole(sesi, 'Super Admin');
  const pin = buatPin_();
  const r = ubahUser_(oleh, emailUser, 'resetPin', function (sh, u) {
    sh.getRange(u.baris, 6, 1, 4).setValues([[hashPin_(pin), 0, '', true]]);
    return { lama: '', baru: '', alasan: 'PIN direset' };
  });
  r.pin = pin;
  return r;
}

/** Pindahkan satu klien ke PIC (Staff aktif) lain, atau lepaskan (emailBaru kosong). PIC lama langsung kehilangan akses. */
function pindahPic(sesi, idKlien, emailBaru) {
  const oleh = wajibRole(sesi, 'Super Admin');
  idKlien = String(idKlien || '');
  if (idKlienSemua_().indexOf(idKlien) === -1) throw new Error('Klien tidak dikenal. Muat ulang halaman.');
  emailBaru = String(emailBaru || '').trim().toLowerCase();
  const ma = masterAdmin_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const lama = gantiPic_(ma, idKlien, emailBaru, oleh);
    SpreadsheetApp.flush();
    return { idKlien: idKlien, lama: lama, baru: emailBaru };
  } finally {
    lock.releaseLock();
  }
}

/** Lepas klien dari semua PIC lain dan (bila emailBaru terisi) berikan ke emailBaru. Pemanggil wajib memegang script lock. */
function gantiPic_(ma, idKlien, emailBaru, oleh) {
  const sh = usersSheet_(ma), rows = sh.getDataRange().getValues();
  const baru = emailBaru ? cariUser_(rows, emailBaru) : null;
  if (emailBaru && (!baru || baru.role !== 'Staff' || baru.status !== 'Aktif')) throw new Error('PIC baru harus user Staff yang aktif.');
  const lama = [];
  for (let i = 1; i < rows.length; i++) {
    const e = String(rows[i][0]).trim();
    const u = e ? cariUser_([[], rows[i]], e) : null;
    if (!u || u.klien.indexOf(idKlien) === -1 || u.email === emailBaru) continue;
    lama.push(u.email);
    const sisa = u.klien.filter(function (x) { return x !== idKlien; });
    sh.getRange(i + 1, 5).setValue(teksKlien_(sisa, u.sejak, bulanIni_()));
    catatRiwayat_(ma, u.email, u.klien, u.sejak, sisa, oleh);
  }
  if (baru && baru.klien.indexOf(idKlien) === -1) {
    sh.getRange(baru.baris, 5).setValue(teksKlien_(baru.klien.concat(idKlien), baru.sejak, bulanIni_()));
    catatRiwayat_(ma, baru.email, baru.klien, baru.sejak, baru.klien.concat(idKlien), oleh);
  }
  ma.getSheetByName('_LOG').appendRow([new Date(), oleh, 'pindahPic', idKlien, lama.join(',') || '-', emailBaru || '-', 'PIC klien dipindah']);
  return lama;
}

/** Tutup masa tugas klien yang dilepas, buka masa tugas klien yang ditambah. Dipanggil di dalam kunci script. */
function catatRiwayat_(ma, email, lama, sejakLama, baru, oleh) {
  const ub = perubahanPic_(lama, baru);
  if (!ub.lepas.length && !ub.tambah.length) return;
  const sh = riwayatSheet_(ma), rows = sh.getDataRange().getValues(), kini = new Date();
  ub.lepas.forEach(function (id) {
    let i = rows.length - 1;
    while (i >= 1 && !(String(rows[i][0]) === id && String(rows[i][1]).trim().toLowerCase() === email && !rows[i][3])) i--;
    if (i >= 1) { sh.getRange(i + 1, 4).setValue(kini); return; }
    // penugasan lama (sebelum ada riwayat): mulai = tanggal 1 bulan "sejak", bila diketahui
    const p = String((sejakLama || {})[id] || '').split('-');
    sh.appendRow([id, email, p.length === 2 ? new Date(+p[0], +p[1] - 1, 1) : '', kini, oleh + ' (data lama)']);
  });
  ub.tambah.forEach(function (id) { sh.appendRow([id, email, kini, '', oleh]); });
}

function riwayatSheet_(ma) {
  let sh = ma.getSheetByName('RIWAYAT_PIC');
  if (!sh) { sh = ma.insertSheet('RIWAYAT_PIC'); sh.getRange(1, 1, 1, HEADER_RIWAYAT.length).setValues([HEADER_RIWAYAT]).setFontWeight('bold'); }
  return sh;
}

/** google.script.run tidak bisa mengirim Date: kirim teks dd/MM/yyyy. */
function tgl_(v) {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM/yyyy') : String(v || '');
}

function ubahUser_(oleh, emailUser, aksi, ubah) {
  const ma = masterAdmin_();
  emailUser = String(emailUser || '').trim().toLowerCase();
  if (emailUser === emailPemilik_(ma)) throw new Error('Akun pemilik tidak bisa diubah dari sini.');
  const sh = usersSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    const u = cariUser_(rows, emailUser);
    if (!u) throw new Error('User tidak ditemukan. Muat ulang daftar user.');
    const c = ubah(sh, u, rows, ma);
    ma.getSheetByName('_LOG').appendRow([new Date(), oleh, aksi, emailUser,
      c.lama ? JSON.stringify(c.lama) : '', c.baru ? JSON.stringify(c.baru) : '', c.alasan]);
    SpreadsheetApp.flush();
    return { email: emailUser };
  } finally {
    lock.releaseLock();
  }
}

/** Sheet USERS dengan kolom PIN (klien lama dari setupAwal hanya punya 5 kolom pertama). */
function usersSheet_(ma) {
  const sh = ma.getSheetByName('USERS');
  const h = sh.getRange(1, 1, 1, HEADER_USERS.length);
  if (h.getValues()[0].join('|') !== HEADER_USERS.join('|')) h.setValues([HEADER_USERS]).setFontWeight('bold');
  return sh;
}

/** Satu klien hanya dipegang satu PIC: tolak klien yang sudah ada di user lain. */
function cekBentrok_(rows, emailSendiri, klien) {
  const b = bentrokKlien_(rows, emailSendiri, klien);
  if (!b.length) return;
  const nama = {};
  klienRows_().forEach(function (r) { nama[String(r[0])] = String(r[1]).replace(/^'/, '') + ' (' + r[4] + ')'; });
  throw new Error('Klien sudah dipegang PIC lain: ' + b.map(function (x) { return (nama[x.id] || x.id) + ' oleh ' + x.email; }).join('; ') +
    '. Lepaskan dulu dari PIC tersebut.');
}

function bulanIni_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
}

function idKlienSemua_() {
  return klienRows_().filter(function (r) { return String(r[0]).trim(); }).map(function (r) { return String(r[0]); });
}

// shortcut: SHA-256 satu putaran; PIN 6 digit mudah ditebak bila sheet USERS bocor. Batas salah login menahan tebakan
//   lewat WebApp. Naikkan ke hash berulang bila USERS pernah dibagikan ke selain pemilik.
function hashPin_(pin) {
  const garam = Utilities.getUuid();
  return garam + ':' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, garam + ':' + pin));
}

function cocokPin_(pin, simpanan) {
  const p = String(simpanan || '').split(':');
  return p.length === 2 && hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, p[0] + ':' + pin)) === p[1];
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/** 6 digit acak dari UUID (sumber acak kriptografis), bukan Math.random. */
function buatPin_() {
  return Utilities.getUuid().replace(/\D/g, '').concat(Utilities.getUuid().replace(/\D/g, '')).slice(0, 6);
}

// ---------------------------------------------------------------- logika murni (diuji di tests/akses.test.js)

/** Baris USERS -> objek user (baris = nomor baris sheet); null bila email tidak ada. Klien_Diizinkan = ID dipisah koma. */
function cariUser_(rows, email) {
  email = String(email).trim().toLowerCase();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(r[0]).trim().toLowerCase() !== email) continue;
    const kunci = r[7] instanceof Date ? r[7].getTime() : Number(r[7]) || 0;
    const klien = [], sejak = {};
    String(r[4] || '').split(',').forEach(function (x) {
      const p = x.trim().split('@');
      if (!p[0]) return;
      klien.push(p[0]);
      if (p[1]) sejak[p[0]] = p[1];
    });
    return { email: email, nama: String(r[1]).replace(/^'/, ''), role: String(r[2]).trim(), status: String(r[3]).trim(),
      klien: klien, sejak: sejak, pinHash: String(r[5] || ''), gagal: Number(r[6]) || 0, kunciSampai: kunci,
      gantiPin: r[8] === true || String(r[8]).trim().toUpperCase() === 'TRUE', baris: i + 1,
      hp: String(r[9] || '').replace(/^'/, ''), masuk: r[10] || '', pinDiganti: r[11] || '',
      editCoa: r[12] === true || String(r[12]).trim().toUpperCase() === 'TRUE', editCoaDiubah: r[13] || '' };
  }
  return null;
}

/** Boleh menambah/mengubah/menonaktifkan akun Master COA: Super Admin, atau Staff yang diberi izin. */
function bolehEditCoa_(u) {
  return !!u && u.status === 'Aktif' && (u.role === 'Super Admin' || (u.role === 'Staff' && !!u.editCoa));
}

function bolehKlien_(u, idKlien) {
  return !!u && u.status === 'Aktif' && (u.role === 'Super Admin' || u.klien.indexOf(String(idKlien)) !== -1);
}

/**
 * Hasil satu percobaan login. ubah = tulis gagal/kunciSampai ke USERS.
 * Email tak dikenal / nonaktif / PIN salah memberi pesan yang sama supaya tidak bisa dipakai menebak email terdaftar.
 */
/** entri = { hash, sampai, coba } dari cache (null = tidak ada). Hasil: { ok, hapus, entri?, pesan? }. */
function nilaiKodeReset_(entri, cocok, sekarang) {
  const basi = 'Kode salah atau sudah kedaluwarsa. Minta kode baru.';
  if (!entri || entri.sampai <= sekarang) return { ok: false, hapus: true, pesan: basi };
  if (cocok) return { ok: true, hapus: true };
  const coba = (entri.coba || 0) + 1;
  if (coba >= RESET_MAKS_COBA) return { ok: false, hapus: true, pesan: 'Kode salah ' + RESET_MAKS_COBA + ' kali. Minta kode baru.' };
  return { ok: false, hapus: false, entri: { hash: entri.hash, sampai: entri.sampai, coba: coba },
    pesan: 'Kode salah. Sisa ' + (RESET_MAKS_COBA - coba) + ' percobaan.' };
}

function nilaiLogin_(u, cocok, sekarang) {
  if (!u || u.status !== 'Aktif') return { ok: false, ubah: false, pesan: PESAN_SALAH };
  if (u.kunciSampai > sekarang) {
    return { ok: false, ubah: false, pesan: 'Terlalu banyak PIN salah. Coba lagi ' + Math.ceil((u.kunciSampai - sekarang) / 60000) + ' menit lagi, atau minta Super Admin reset PIN.' };
  }
  if (cocok) return { ok: true, ubah: u.gagal > 0 || u.kunciSampai > 0, gagal: 0, kunciSampai: 0 };
  const g = u.gagal + 1;
  if (g >= MAKS_GAGAL) return { ok: false, ubah: true, gagal: 0, kunciSampai: sekarang + KUNCI_MENIT * 60000,
    pesan: 'Terlalu banyak PIN salah. Akun dikunci ' + KUNCI_MENIT + ' menit.' };
  return { ok: false, ubah: true, gagal: g, kunciSampai: 0, pesan: PESAN_SALAH };
}

/** Klien user lain (Staff) yang ikut diminta. */
function bentrokKlien_(rows, emailSendiri, klien) {
  emailSendiri = String(emailSendiri).trim().toLowerCase();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const e = String(rows[i][0]).trim().toLowerCase();
    if (!e || e === emailSendiri) continue;
    cariUser_([[], rows[i]], e).klien.forEach(function (id) { if (klien.indexOf(id) !== -1) out.push({ id: id, email: e }); });
  }
  return out;
}

function perubahanPic_(lama, baru) {
  return { lepas: lama.filter(function (x) { return baru.indexOf(x) === -1; }), tambah: baru.filter(function (x) { return lama.indexOf(x) === -1; }) };
}

/** Klien yang sudah dipegang mempertahankan bulan mulainya; klien baru diberi bulan ini. */
function teksKlien_(klien, sejakLama, bulanIni) {
  return klien.map(function (id) { return id + '@' + ((sejakLama || {})[id] || bulanIni); }).join(',');
}

/** null bila PIN baru boleh dipakai; selain itu pesan kesalahannya. */
function validasiPinBaru_(pinLama, pinBaru) {
  if (!/^\d{6}$/.test(pinBaru)) return 'PIN baru harus 6 digit angka.';
  if (pinBaru === pinLama) return 'PIN baru tidak boleh sama dengan PIN lama.';
  if (/^(\d)\1{5}$/.test(pinBaru) || '0123456789'.indexOf(pinBaru) !== -1 || '9876543210'.indexOf(pinBaru) !== -1) {
    return 'PIN terlalu mudah ditebak (angka sama atau berurutan). Pilih PIN lain.';
  }
  return null;
}

/** Bulan-tahun mulai–sampai dan lamanya satu masa tugas PIC. Bulan mulai dan bulan selesai sama-sama dihitung. */
function masaTugas_(mulai, selesai, kini) {
  const bln = function (d) { return d instanceof Date ? NAMA_BLN[d.getMonth()] + ' ' + d.getFullYear() : ''; };
  const akhir = selesai instanceof Date ? selesai : kini;
  let lama = '—';
  if (mulai instanceof Date) {
    const n = (akhir.getFullYear() - mulai.getFullYear()) * 12 + akhir.getMonth() - mulai.getMonth() + 1;
    const t = Math.floor(n / 12), b = n % 12;
    lama = [t ? t + ' tahun' : '', b ? b + ' bulan' : ''].filter(Boolean).join(' ') || '—';
  }
  return { dari: bln(mulai) || '?', sampai: selesai instanceof Date ? bln(selesai) : 'sekarang', lama: lama };
}

function validasiProfilSaya_(data) {
  data = data || {};
  const nama = String(data.nama || '').trim().replace(/\s+/g, ' ');
  const hp = String(data.hp || '').trim().replace(/\s+/g, ' ');
  if (!nama) throw new Error('Nama wajib diisi.');
  if (nama.length > 100) throw new Error('Nama maksimal 100 karakter.');
  if (hp && !/^\+?[0-9][0-9 \-]{5,19}$/.test(hp)) throw new Error('No. HP hanya boleh angka, spasi, tanda - dan + di depan (6–20 karakter).');
  return { nama: nama, hp: hp };
}

function validasiEmail_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/.test(email) || email.length > 254) throw new Error('Format email tidak valid.');
  return email;
}

function validasiUser_(data, idKlienValid) {
  data = data || {};
  const role = String(data.role || '').trim(), status = String(data.status || '').trim();
  if (ROLE_VALID.indexOf(role) === -1) throw new Error('Role harus Super Admin atau Staff.');
  if (STATUS_USER_VALID.indexOf(status) === -1) throw new Error('Status harus Aktif atau Nonaktif.');
  const klien = (Array.isArray(data.klien) ? data.klien : []).map(String)
    .filter(function (x, i, a) { return a.indexOf(x) === i; });
  const asing = klien.filter(function (x) { return idKlienValid.indexOf(x) === -1; });
  if (asing.length) throw new Error('Klien tidak dikenal: ' + asing.join(', ') + '. Muat ulang halaman.');
  const nama = String(data.nama || '').trim().replace(/\s+/g, ' ');
  if (nama.length > 100) throw new Error('Nama maksimal 100 karakter.');
  return { role: role, status: status, klien: role === 'Super Admin' ? [] : klien, nama: nama };
}

if (typeof module !== 'undefined') module.exports = { nilaiKodeReset_: nilaiKodeReset_, cariUser_: cariUser_, bolehKlien_: bolehKlien_, validasiUser_: validasiUser_,
  nilaiLogin_: nilaiLogin_, validasiEmail_: validasiEmail_, bentrokKlien_: bentrokKlien_, teksKlien_: teksKlien_,
  validasiPinBaru_: validasiPinBaru_, perubahanPic_: perubahanPic_, masaTugas_: masaTugas_, validasiProfilSaya_: validasiProfilSaya_, bolehEditCoa_: bolehEditCoa_ };
