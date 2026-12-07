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
var HEADER_USERS = ['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan', 'PIN_Hash', 'Gagal_Login', 'Terkunci_Sampai'];
var SESI_DETIK = 21600;       // 6 jam (batas maksimum CacheService)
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
  const ma = masterAdmin_();
  const pemilik = emailPemilik_(ma);
  if (String(Session.getActiveUser().getEmail() || '').trim().toLowerCase() === pemilik) {
    return { email: pemilik, nama: 'Pemilik', role: 'Super Admin', status: 'Aktif', klien: [], pemilik: true };
  }
  const cache = CacheService.getScriptCache();
  const email = sesi ? cache.get('sesi:' + sesi) : null;
  if (!email) throw new Error('Sesi berakhir. Silakan masuk lagi dengan email dan PIN.');
  const u = cariUser_(ma.getSheetByName('USERS').getDataRange().getValues(), email);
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

function login(email, pin) {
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
  } finally {
    lock.releaseLock();
  }
  if (!hasil.ok) throw new Error(hasil.pesan);
  const sesi = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('sesi:' + sesi, email, SESI_DETIK);
  return { sesi: sesi, email: email, nama: u.nama, role: u.role, pemilik: false };
}

/** Saat halaman dibuka: pulihkan sesi (atau kenali pemilik). Gagal = tampilkan form masuk. */
function sesiSaya(sesi) {
  const u = wajibAktif_(sesi);
  return { sesi: u.pemilik ? '' : sesi, email: u.email, nama: u.nama, role: u.role, pemilik: !!u.pemilik };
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
      .map(function (u) { return { email: u.email, nama: u.nama, role: u.role, status: u.status, klien: u.klien,
        terkunci: !!u.kunciSampai && u.kunciSampai > Date.now() }; }),
    klien: klienRows_().filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return { id: String(r[0]), nama: String(r[1]).replace(/^'/, ''), tahun: String(r[4]) }; })
  };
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
    if (cariUser_(sh.getDataRange().getValues(), email)) throw new Error('Email ' + email + ' sudah terdaftar.');
    const pin = buatPin_();
    sh.appendRow([email, teksAman_(nama), baru.role, 'Aktif', baru.klien.join(','), hashPin_(pin), 0, '']);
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
  return ubahUser_(oleh, emailUser, 'simpanUser', function (sh, u) {
    sh.getRange(u.baris, 3, 1, 3).setValues([[baru.role, baru.status, baru.klien.join(',')]]);
    return { lama: { role: u.role, status: u.status, klien: u.klien }, baru: baru, alasan: 'Role/status/klien diubah' };
  });
}

/** PIN baru (misal staf lupa PIN atau terkunci). Kunci & hitungan salah ikut direset. */
function resetPin(sesi, emailUser) {
  const oleh = wajibRole(sesi, 'Super Admin');
  const pin = buatPin_();
  const r = ubahUser_(oleh, emailUser, 'resetPin', function (sh, u) {
    sh.getRange(u.baris, 6, 1, 3).setValues([[hashPin_(pin), 0, '']]);
    return { lama: '', baru: '', alasan: 'PIN direset' };
  });
  r.pin = pin;
  return r;
}

function ubahUser_(oleh, emailUser, aksi, ubah) {
  const ma = masterAdmin_();
  emailUser = String(emailUser || '').trim().toLowerCase();
  if (emailUser === emailPemilik_(ma)) throw new Error('Akun pemilik tidak bisa diubah dari sini.');
  const sh = usersSheet_(ma);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const u = cariUser_(sh.getDataRange().getValues(), emailUser);
    if (!u) throw new Error('User tidak ditemukan. Muat ulang daftar user.');
    const c = ubah(sh, u);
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
    return { email: email, nama: String(r[1]).replace(/^'/, ''), role: String(r[2]).trim(), status: String(r[3]).trim(),
      klien: String(r[4] || '').split(',').map(function (x) { return x.trim(); }).filter(String),
      pinHash: String(r[5] || ''), gagal: Number(r[6]) || 0, kunciSampai: kunci, baris: i + 1 };
  }
  return null;
}

function bolehKlien_(u, idKlien) {
  return !!u && u.status === 'Aktif' && (u.role === 'Super Admin' || u.klien.indexOf(String(idKlien)) !== -1);
}

/**
 * Hasil satu percobaan login. ubah = tulis gagal/kunciSampai ke USERS.
 * Email tak dikenal / nonaktif / PIN salah memberi pesan yang sama supaya tidak bisa dipakai menebak email terdaftar.
 */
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
  return { role: role, status: status, klien: role === 'Super Admin' ? [] : klien };
}

if (typeof module !== 'undefined') module.exports = { cariUser_: cariUser_, bolehKlien_: bolehKlien_, validasiUser_: validasiUser_,
  nilaiLogin_: nilaiLogin_, validasiEmail_: validasiEmail_ };
