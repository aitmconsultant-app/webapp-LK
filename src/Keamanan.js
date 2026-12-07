/**
 * Keamanan & pengguna.
 * Tahap 1.3: wajibPemilik() - hanya OWNER_EMAIL (CONFIG MASTER_ADMIN). Dipakai fungsi pemeliharaan yang dijalankan dari editor.
 * Tahap 2.1: WebApp dijalankan "sebagai pengguna yang mengakses" (Gmail gratis tidak memberi email staf bila "sebagai saya"),
 *   jadi izin Drive = pagar utama, wajibAkses()/wajibRole() = pagar kedua di setiap fungsi backend.
 *   Pemilik selalu Super Admin (tidak perlu baris USERS) supaya tidak pernah terkunci di luar.
 */
var ROLE_VALID = ['Super Admin', 'Staff'];
var STATUS_USER_VALID = ['Pending', 'Aktif', 'Nonaktif'];
var MAKS_PENDAFTAR = 50; // antrean pendaftaran di Script Properties (batas 9 KB per nilai)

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
function wajibRole(role) {
  const u = wajibAktif_();
  if (u.role !== role) throw new Error('Akses ditolak: hanya ' + role + ' yang boleh melakukan ini.');
  return u.email;
}

/** Pengguna aktif yang diizinkan membuka klien ini (Super Admin: semua klien). Mengembalikan email. */
function wajibAkses(idKlien) {
  const u = wajibAktif_();
  if (!bolehKlien_(u, idKlien)) throw new Error('Akses ditolak: Anda tidak diizinkan membuka klien ini.');
  return u.email;
}

function wajibAktif_() {
  const u = penggunaSaatIni_();
  if (!u || u.status !== 'Aktif') throw new Error('Akses ditolak: akun Anda belum disetujui atau sudah dinonaktifkan.');
  return u;
}

function emailSaatIni_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!email) throw new Error('Akses ditolak: identitas pengguna tidak diketahui.');
  return email;
}

function emailPemilik_(ma) {
  const baris = ma.getSheetByName('CONFIG').getDataRange().getValues()
    .filter(function (r) { return String(r[0]).trim() === 'OWNER_EMAIL'; })[0];
  const owner = baris ? String(baris[1]).trim().toLowerCase() : '';
  if (!owner) throw new Error('OWNER_EMAIL belum diisi di sheet CONFIG MASTER_ADMIN.');
  return owner;
}

/** Pengguna yang login, atau null bila belum terdaftar / MASTER_ADMIN belum dibagikan kepadanya (= belum disetujui). */
function penggunaSaatIni_() {
  const email = emailSaatIni_();
  const id = PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID');
  if (!id) return null;
  let pemilik, rows;
  // Izin Drive baru dicek saat isi sel dibaca, jadi semua pembacaan MASTER_ADMIN ada di dalam try.
  // Gagal baca = belum dibagikan = belum disetujui; kecuali OWNER_EMAIL kosong (salah konfigurasi, tetap dilempar).
  try {
    const ma = SpreadsheetApp.openById(id);
    pemilik = emailPemilik_(ma);
    rows = email === pemilik ? [] : ma.getSheetByName('USERS').getDataRange().getValues();
  } catch (e) {
    if (/^OWNER_EMAIL/.test(e.message)) throw e;
    return null;
  }
  if (email === pemilik) return { email: email, nama: 'Pemilik', role: 'Super Admin', status: 'Aktif', klien: [], pemilik: true };
  return cariUser_(rows, email);
}

// ---------------------------------------------------------------- pendaftaran (halaman Daftar)

/**
 * Staf baru belum punya akses ke MASTER_ADMIN (script berjalan sebagai dia), jadi pendaftaran ditampung di
 * Script Properties lalu dipindah ke USERS (status Pending) saat Super Admin membuka Kelola User.
 */
function daftarSaya(nama) {
  const email = emailSaatIni_();
  nama = String(nama || '').trim().replace(/\s+/g, ' ');
  if (!nama) throw new Error('Nama wajib diisi.');
  if (nama.length > 100) throw new Error('Nama maksimal 100 karakter.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const antre = bacaPendaftar_();
    if (!antre[email] && Object.keys(antre).length >= MAKS_PENDAFTAR) throw new Error('Antrean pendaftaran penuh. Hubungi Super Admin.');
    antre[email] = { nama: nama, waktu: new Date().toISOString() };
    PropertiesService.getScriptProperties().setProperty('PENDAFTAR', JSON.stringify(antre));
    return { email: email };
  } finally {
    lock.releaseLock();
  }
}

function bacaPendaftar_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PENDAFTAR') || '{}'); } catch (e) { return {}; }
}

// ---------------------------------------------------------------- Kelola User (Super Admin)

/** Daftar user + klien untuk dicentang. Pendaftar baru dipindah dulu ke USERS sebagai Pending. */
function daftarUser() {
  const email = wajibRole('Super Admin');
  const ma = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('MASTER_ADMIN_ID'));
  const sh = ma.getSheetByName('USERS');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const antre = bacaPendaftar_();
    const ada = sh.getDataRange().getValues().map(function (r) { return String(r[0]).trim().toLowerCase(); });
    Object.keys(antre).forEach(function (e) {
      if (ada.indexOf(e) !== -1) return;
      sh.appendRow([e, teksAman_(antre[e].nama), 'Staff', 'Pending', '']);
      ma.getSheetByName('_LOG').appendRow([new Date(), email, 'daftarUser', e, '', 'Pending', 'Pendaftaran baru dari halaman Daftar']);
    });
    PropertiesService.getScriptProperties().deleteProperty('PENDAFTAR');
  } finally {
    lock.releaseLock();
  }
  const pemilik = emailPemilik_(ma);
  return {
    users: sh.getDataRange().getValues().slice(1).filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return cariUser_([[], r], String(r[0])); })
      .filter(function (u) { return u.email !== pemilik; }),
    klien: klienRows_().filter(function (r) { return String(r[0]).trim(); })
      .map(function (r) { return { id: String(r[0]), nama: String(r[1]).replace(/^'/, ''), tahun: String(r[4]) }; })
  };
}

/**
 * Simpan role/status/klien satu user, lalu samakan izin Drive dengan izin baru:
 * Super Admin = Editor folder KN-Akuntansi (semua klien + MASTER_ADMIN); Staff = Viewer MASTER_ADMIN + Editor folder tahun klien
 * yang dicentang; Pending/Nonaktif = tanpa akses. Selisih lama -> baru saja yang dibagikan/dicabut.
 */
function simpanUser(emailUser, data) {
  const email = wajibRole('Super Admin');
  const props = PropertiesService.getScriptProperties();
  const ma = SpreadsheetApp.openById(props.getProperty('MASTER_ADMIN_ID'));
  const sh = ma.getSheetByName('USERS');
  emailUser = String(emailUser || '').trim().toLowerCase();
  if (emailUser === emailPemilik_(ma)) throw new Error('Akun pemilik tidak bisa diubah dari sini.');
  const klienRows = klienRows_().filter(function (r) { return String(r[0]).trim(); });
  const baru = validasiUser_(data, klienRows.map(function (r) { return String(r[0]); }));

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Sedang ada proses lain. Tunggu sebentar lalu coba lagi.');
  try {
    const rows = sh.getDataRange().getValues();
    let i = 0;
    for (let k = 1; k < rows.length; k++) if (String(rows[k][0]).trim().toLowerCase() === emailUser) i = k;
    if (!i) throw new Error('User tidak ditemukan. Muat ulang daftar user.');
    const lama = cariUser_(rows, emailUser);
    const sasaran = { email: emailUser, role: baru.role, status: baru.status, klien: baru.klien };
    const ids = { root: props.getProperty('KN_ROOT_FOLDER_ID'), master: props.getProperty('MASTER_ADMIN_ID') };
    const beda = selisihAkses_(aksesSeharusnya_(lama, klienRows, ids), aksesSeharusnya_(sasaran, klienRows, ids));

    const gagal = [];
    beda.cabut.concat(beda.beri).forEach(function (a) {
      const beri = beda.beri.indexOf(a) !== -1;
      try {
        const obj = a.folder ? DriveApp.getFolderById(a.id) : DriveApp.getFileById(a.id);
        if (a.peran === 'edit') { if (beri) obj.addEditor(emailUser); else obj.removeEditor(emailUser); }
        else if (beri) obj.addViewer(emailUser); else obj.removeViewer(emailUser);
      } catch (e) { gagal.push((beri ? 'beri ' : 'cabut ') + a.peran + ' ' + a.id + ': ' + e.message); }
    });

    sh.getRange(i + 1, 3, 1, 3).setValues([[baru.role, baru.status, baru.klien.join(',')]]);
    ma.getSheetByName('_LOG').appendRow([new Date(), email, 'simpanUser', emailUser,
      JSON.stringify({ role: lama.role, status: lama.status, klien: lama.klien }),
      JSON.stringify({ role: baru.role, status: baru.status, klien: baru.klien }),
      'Dibagikan ' + beda.beri.length + ', dicabut ' + beda.cabut.length + (gagal.length ? '; GAGAL: ' + gagal.join(' | ') : '')]);
    SpreadsheetApp.flush();
    return { email: emailUser, dibagikan: beda.beri.length, dicabut: beda.cabut.length, gagal: gagal };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- logika murni (diuji di tests/akses.test.js)

/** Baris USERS -> objek user; null bila email tidak ada. Klien_Diizinkan = ID klien dipisah koma. */
function cariUser_(rows, email) {
  email = String(email).trim().toLowerCase();
  const r = rows.slice(1).filter(function (x) { return String(x[0]).trim().toLowerCase() === email; })[0];
  if (!r) return null;
  return { email: email, nama: String(r[1]).replace(/^'/, ''), role: String(r[2]).trim(), status: String(r[3]).trim(),
    klien: String(r[4] || '').split(',').map(function (x) { return x.trim(); }).filter(String) };
}

function bolehKlien_(u, idKlien) {
  return !!u && u.status === 'Aktif' && (u.role === 'Super Admin' || u.klien.indexOf(String(idKlien)) !== -1);
}

function validasiUser_(data, idKlienValid) {
  data = data || {};
  const role = String(data.role || '').trim(), status = String(data.status || '').trim();
  if (ROLE_VALID.indexOf(role) === -1) throw new Error('Role harus Super Admin atau Staff.');
  if (STATUS_USER_VALID.indexOf(status) === -1) throw new Error('Status harus Pending, Aktif, atau Nonaktif.');
  const klien = (Array.isArray(data.klien) ? data.klien : []).map(String)
    .filter(function (x, i, a) { return a.indexOf(x) === i; });
  const asing = klien.filter(function (x) { return idKlienValid.indexOf(x) === -1; });
  if (asing.length) throw new Error('Klien tidak dikenal: ' + asing.join(', ') + '. Muat ulang halaman.');
  return { role: role, status: status, klien: role === 'Super Admin' ? [] : klien };
}

/** Izin Drive yang seharusnya dimiliki user. ids = { root, master }. */
function aksesSeharusnya_(u, klienRows, ids) {
  if (!u || u.status !== 'Aktif') return [];
  if (u.role === 'Super Admin') return [{ id: ids.root, folder: true, peran: 'edit' }];
  return [{ id: ids.master, folder: false, peran: 'lihat' }].concat(klienRows
    .filter(function (r) { return u.klien.indexOf(String(r[0])) !== -1 && String(r[6]).trim(); })
    .map(function (r) { return { id: String(r[6]), folder: true, peran: 'edit' }; }));
}

function selisihAkses_(lama, baru) {
  const kunci = function (a) { return a.id + '|' + a.peran; };
  const kl = lama.map(kunci), kb = baru.map(kunci);
  return { cabut: lama.filter(function (a) { return kb.indexOf(kunci(a)) === -1; }),
    beri: baru.filter(function (a) { return kl.indexOf(kunci(a)) === -1; }) };
}

if (typeof module !== 'undefined') module.exports = { cariUser_: cariUser_, bolehKlien_: bolehKlien_, validasiUser_: validasiUser_,
  aksesSeharusnya_: aksesSeharusnya_, selisihAkses_: selisihAkses_ };
