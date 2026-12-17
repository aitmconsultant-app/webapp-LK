// Jalankan: node tests/akses.test.js
const assert = require('assert');
const A = require('../src/Keamanan.js');
const KUNCI = new Date(2026, 11, 7, 17, 0);
const USERS = [['Email', 'Nama', 'Role', 'Status', 'Klien_Diizinkan', 'PIN_Hash', 'Gagal_Login', 'Terkunci_Sampai', 'Wajib_Ganti_PIN'],
  ['Staf@Gmail.com', 'Staf A', 'Staff', 'Aktif', 'KLN-1@2026-11, KLN-2', 'garam:hash', 2, '', true],
  ['sa@gmail.com', 'Bos', 'Super Admin', 'Aktif', '', '', '', ''],
  ['lama@gmail.com', 'Lama', 'Staff', 'Nonaktif', 'KLN-1', '', 0, KUNCI]];
const staf = A.cariUser_(USERS, ' staf@gmail.com ');
assert.deepStrictEqual(staf, { email: 'staf@gmail.com', nama: 'Staf A', role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-2'],
  sejak: { 'KLN-1': '2026-11' }, pinHash: 'garam:hash', gagal: 2, kunciSampai: 0, gantiPin: true, baris: 2, hp: '', masuk: '', pinDiganti: '', editCoa: false, editCoaDiubah: '' });
assert.strictEqual(A.cariUser_(USERS, 'sa@gmail.com').gantiPin, false);
assert.strictEqual(A.cariUser_(USERS, 'lama@gmail.com').kunciSampai, KUNCI.getTime());
assert.strictEqual(A.cariUser_(USERS, 'asing@gmail.com'), null);

// wajibAkses: staf hanya klien yang dicentang, Super Admin semua, Nonaktif tidak ada.
assert.strictEqual(A.bolehKlien_(staf, 'KLN-1'), true);
assert.strictEqual(A.bolehKlien_(staf, 'KLN-3'), false);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'sa@gmail.com'), 'KLN-3'), true);
assert.strictEqual(A.bolehKlien_(A.cariUser_(USERS, 'lama@gmail.com'), 'KLN-1'), false);
assert.strictEqual(A.bolehKlien_(null, 'KLN-1'), false);

// login: pesan sama untuk email asing / nonaktif / PIN salah; dikunci setelah 5x salah; benar = reset hitungan.
const t = 1e12, SALAH = /Email atau PIN salah/;
assert.match(A.nilaiLogin_(null, false, t).pesan, SALAH);
assert.deepStrictEqual(A.nilaiLogin_(A.cariUser_(USERS, 'lama@gmail.com'), true, t), { ok: false, ubah: false, pesan: 'Email atau PIN salah.' });
let r = A.nilaiLogin_(staf, false, t);
assert.deepStrictEqual([r.ok, r.ubah, r.gagal, r.kunciSampai], [false, true, 3, 0]);
assert.match(r.pesan, SALAH);
r = A.nilaiLogin_(Object.assign({}, staf, { gagal: 4 }), false, t);
assert.deepStrictEqual([r.ok, r.gagal, r.kunciSampai], [false, 0, t + 15 * 60000]);
assert.match(r.pesan, /dikunci 15 menit/);
r = A.nilaiLogin_(Object.assign({}, staf, { kunciSampai: t + 60000 }), true, t); // PIN benar pun ditolak saat terkunci
assert.deepStrictEqual([r.ok, r.ubah], [false, false]);
assert.match(r.pesan, /1 menit lagi/);
assert.deepStrictEqual(A.nilaiLogin_(staf, true, t), { ok: true, ubah: true, gagal: 0, kunciSampai: 0 });
assert.strictEqual(A.nilaiLogin_(Object.assign({}, staf, { gagal: 0 }), true, t).ubah, false);
assert.strictEqual(A.nilaiLogin_(Object.assign({}, staf, { gagal: 0, kunciSampai: t - 1 }), true, t).ok, true); // kunci kedaluwarsa

// validasi input Kelola User (data dari browser tidak dipercaya)
assert.strictEqual(A.validasiEmail_(' Staf.Baru@Gmail.COM '), 'staf.baru@gmail.com');
['', 'staf', 'a@b', 'a b@c.com', 'a@b.com,c@d.com'].forEach((e) => assert.throws(() => A.validasiEmail_(e), /Format email/));
const valid = ['KLN-1', 'KLN-2'];
assert.deepStrictEqual(A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-1', 'KLN-1'] }, valid), { role: 'Staff', status: 'Aktif', klien: ['KLN-1'], nama: '' });
assert.deepStrictEqual(A.validasiUser_({ role: 'Super Admin', status: 'Aktif', klien: ['KLN-1'] }, valid).klien, []);
assert.throws(() => A.validasiUser_({ role: 'Admin', status: 'Aktif' }, valid), /Role harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Pending' }, valid), /Status harus/);
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: ['KLN-9'] }, valid), /tidak dikenal: KLN-9/);

// satu klien satu PIC; bulan mulai dipertahankan untuk klien lama, klien baru = bulan ini
assert.deepStrictEqual(A.bentrokKlien_(USERS, 'baru@gmail.com', ['KLN-1', 'KLN-3']),
  [{ id: 'KLN-1', email: 'staf@gmail.com' }, { id: 'KLN-1', email: 'lama@gmail.com' }]);
assert.deepStrictEqual(A.bentrokKlien_(USERS, 'STAF@gmail.com', ['KLN-2']), []); // milik sendiri bukan bentrok
assert.strictEqual(A.teksKlien_(['KLN-1', 'KLN-3'], { 'KLN-1': '2026-11' }, '2026-12'), 'KLN-1@2026-11,KLN-3@2026-12');
assert.strictEqual(A.teksKlien_([], {}, '2026-12'), '');
assert.deepStrictEqual(A.perubahanPic_(['K1', 'K2'], ['K2', 'K3']), { lepas: ['K1'], tambah: ['K3'] });
assert.deepStrictEqual(A.perubahanPic_(['K1'], ['K1']), { lepas: [], tambah: [] });

// PIN baru buatan user
assert.strictEqual(A.validasiPinBaru_('111222', '583920'), null);
assert.match(A.validasiPinBaru_('111222', '12345'), /6 digit/);
assert.match(A.validasiPinBaru_('583920', '583920'), /tidak boleh sama/);
['000000', '123456', '987654', '345678'].forEach((p) => assert.match(A.validasiPinBaru_('111222', p), /mudah ditebak/));
console.log('akses.test.js: semua lulus');

// Masa tugas PIC: bulan-tahun mulai–sampai + lamanya (bulan mulai dan selesai ikut dihitung).
const kini = new Date(2026, 11, 18);
assert.deepStrictEqual(A.masaTugas_(new Date(2026, 0, 5), new Date(2026, 2, 20), kini), { dari: 'Jan 2026', sampai: 'Mar 2026', lama: '3 bulan' });
assert.deepStrictEqual(A.masaTugas_(new Date(2025, 9, 1), '', kini), { dari: 'Okt 2025', sampai: 'sekarang', lama: '1 tahun 3 bulan' });
assert.deepStrictEqual(A.masaTugas_(new Date(2025, 11, 1), new Date(2026, 10, 30), kini), { dari: 'Des 2025', sampai: 'Nov 2026', lama: '1 tahun' });
assert.deepStrictEqual(A.masaTugas_('', new Date(2026, 1, 1), kini), { dari: '?', sampai: 'Feb 2026', lama: '—' });
// Profil: nama wajib (maks 100), No. HP opsional hanya angka, spasi, +, -.
assert.deepStrictEqual(A.validasiProfilSaya_({ nama: '  Admin   A ', hp: ' 0812-3456 7890 ' }), { nama: 'Admin A', hp: '0812-3456 7890' });
assert.deepStrictEqual(A.validasiProfilSaya_({ nama: 'B', hp: '' }), { nama: 'B', hp: '' });
assert.throws(() => A.validasiProfilSaya_({ nama: ' ', hp: '' }), /Nama wajib/);
assert.throws(() => A.validasiProfilSaya_({ nama: 'B', hp: '=HYPERLINK("x")' }), /No. HP/);
// Kolom baru USERS di ujung kanan: No HP, masuk terakhir, PIN diganti.
const ext = [[], ['x@a.id', 'X', 'Staff', 'Aktif', '', 'h', 0, '', false, '0812', new Date(2026, 11, 1, 8, 5), new Date(2026, 10, 3)]];
assert.strictEqual(A.cariUser_(ext, 'x@a.id').hp, '0812');
assert.strictEqual(A.cariUser_(ext, 'x@a.id').pinDiganti.getDate(), 3);
console.log('akses.test.js profil OK');
// Super Admin boleh ubah nama user lewat simpanUser: nama ikut divalidasi (opsional, kosong = tidak diubah).
assert.strictEqual(A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: [], nama: '  Admin   B ' }, []).nama, 'Admin B');
assert.strictEqual(A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: [] }, []).nama, '');
assert.throws(() => A.validasiUser_({ role: 'Staff', status: 'Aktif', klien: [], nama: 'x'.repeat(101) }, []), /maksimal 100/);
console.log('akses.test.js nama OK');
// Izin edit Master COA per Staff: kolom ke-13 (TRUE), waktu diubah kolom ke-14.
const izin = [[], ['s@a.id', 'S', 'Staff', 'Aktif', '', 'h', 0, '', false, '', '', '', true, new Date(2026, 11, 2)],
  ['t@a.id', 'T', 'Staff', 'Aktif', '', 'h', 0, '', false]];
assert.strictEqual(A.cariUser_(izin, 's@a.id').editCoa, true);
assert.strictEqual(A.cariUser_(izin, 't@a.id').editCoa, false);
assert.strictEqual(A.bolehEditCoa_(A.cariUser_(izin, 's@a.id')), true);
assert.strictEqual(A.bolehEditCoa_(A.cariUser_(izin, 't@a.id')), false);
assert.strictEqual(A.bolehEditCoa_({ role: 'Super Admin', status: 'Aktif' }), true);
assert.strictEqual(A.bolehEditCoa_(Object.assign(A.cariUser_(izin, 's@a.id'), { status: 'Nonaktif' })), false);
console.log('akses.test.js izin COA OK');

// nilaiKodeReset_ (Lupa PIN): kode berlaku sampai waktu "sampai", sekali pakai, maks 5x salah.
const T0 = 1000000, ENTRI = { hash: 'x', sampai: T0 + 1800000, coba: 0 };
assert.deepStrictEqual(A.nilaiKodeReset_(ENTRI, true, T0), { ok: true, hapus: true });
assert.deepStrictEqual(A.nilaiKodeReset_(null, true, T0).hapus, true);
assert.match(A.nilaiKodeReset_(Object.assign({}, ENTRI, { sampai: T0 }), true, T0).pesan, /kedaluwarsa/);
const salah1 = A.nilaiKodeReset_(ENTRI, false, T0);
assert.deepStrictEqual([salah1.ok, salah1.hapus, salah1.entri.coba], [false, false, 1]);
assert.match(salah1.pesan, /Sisa 4/);
const salah5 = A.nilaiKodeReset_(Object.assign({}, ENTRI, { coba: 4 }), false, T0);
assert.deepStrictEqual([salah5.ok, salah5.hapus], [false, true]);
assert.match(salah5.pesan, /Minta kode baru/);
console.log('lupa PIN OK');
