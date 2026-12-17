# Revisi WebApp LK — spesifikasi (17 Des 2026)

Status: **disetujui pemilik (17 Des 2026).** Menggantikan `2026-12-13-revisi-webapp-lk-design.md`.
Acuan tampilan dan warna: `wireframe-revisi/hifi.html` (alur dan aturan sama dengan `wireframe-revisi/index.html`). Catatan lengkap tiap layar ada di tooltip wireframe dan berlaku sebagai
aturan; dokumen ini tidak mengulang semuanya. Angka dan nama di wireframe adalah contoh.

## Tujuan
Semua pekerjaan dilakukan lewat web (tanpa membuka Google Sheet), laporan bisa disesuaikan ke tax plan lewat data
dasarnya, upload dokumen membaca semua transaksi, dan menu lebih mudah dipakai.

**Bukan tujuan sekarang:** pencocokan otomatis Target Tax Plan (kotaknya ada, nonaktif), Dashboard Staff.

**Gagal bila:** fungsi yang sekarang jalan jadi rusak, staf menerima versi setengah jadi, atau data klien asli berubah
karena pengujian.

## Pendekatan
- **Dipilih:** server dipertahankan, kerangka tampilan ditulis ulang, halaman dipindah satu per satu.
- Buat ulang dari nol: ditolak, karena mengulang login, hak akses, proses, laporan dan OCR yang sudah diuji.
- Menambal `Index.html` yang ada: ditolak, karena halaman dipanggil berdasarkan nomor urut menu.

## Aturan kode
- Satu file per halaman (pola `include_` yang sudah ada). Halaman dipanggil dengan nama, bukan nomor urut.
- Gaya, sidebar, tooltip dan komponen "Periksa Input" dibuat sekali, dipakai bersama.
- Kode wireframe tidak disalin.
- Nama fungsi server yang ada dipertahankan. Validasi dan cek hak akses tetap di server.
- Edit data = tandai Batal + catat log. Bulan Locked ditolak. Kolom rumus template tidak ditimpa.

## Menu dan halaman
"Ada" = fungsi server sudah ada. "Baru" = belum ditemukan, perlu dibuat.

| Menu | Isi | Server |
|---|---|---|
| Masuk | Email + PIN, ganti PIN pertama | Ada |
| Lupa PIN | Link email, 30 menit, sekali pakai, pesan sama walau email tak terdaftar, membuka kunci PIN | Baru (izin kirim email) |
| Dashboard (Super Admin) | 4 angka ringkas, klien per bidang, progress 12 bulan (filter PIC), Perlu tindakan | Sebagian (`ringkasanKlien` per klien; rekap semua klien baru) |
| Profil Saya | Lihat; edit nama dan No. HP; ganti PIN; masuk terakhir; PIN terakhir diganti | `gantiPin` ada; sisanya baru (kolom baru di tab user) |
| Klien | Daftar + cari, profil, tambah/edit, hapus | Ada |
| Input → Transaksi | Input manual, Upload Dokumen, Import Excel; pilih klien + jenis input; Periksa Input seragam, 20 per halaman, dobel merah dan menahan Simpan | Ada untuk dasarnya; rekening koran per baris, cek saldo dan Tujuan per baris perlu dicek/dibuat |
| Input → Data Dasar | Saldo Awal, Aset Tetap, Jadwal Penyesuaian (+ pintasan ke Master Barang); tambah, edit, upload, import | Baru |
| Laporan | 1. Pilih & Proses (Proses Bulan + jurnal penyesuaian), status per bulan; 2. Tampilkan; tab mengikuti bidang usaha; cek kesehatan; Export; Final/Kunci | Ada, kecuali tab yang belum tampil dan pembanding |
| Penyesuaian → Tax Plan | Mulai → Edit data → Proses ulang → Bandingkan → Simpan | Baru (angka "sebelum", daftar perubahan) |
| Penyesuaian → Koreksi Fiskal | Tidak berubah | Ada |
| Pengaturan → Master COA / Daftar COA | Daftar, edit (Super Admin), tambah akun klien, upload massal | Ada, kecuali upload massal |
| Pengaturan → Master Barang | Per klien DAGANG/MANUFAKTUR, hanya nonaktifkan, maks. 499 | Baru |
| Pengaturan → Kelola User | Daftar, tambah/edit, reset PIN, nonaktifkan, penugasan (satu klien satu PIC) | Ada |

Hak akses: Staff hanya klien yang dia pegang; Kelola User hanya Super Admin.
Logo: slot ±4:1 di atas sidebar, versi putih (file menyusul dimasukkan).

## Rincian yang mudah terlewat
- **Pembanding:** Tidak/1/2/3 tahun, hanya tahun sebelum tahun utama dari klien dengan NPWP sama di aplikasi; kolom
  angka + %; hanya di web, tidak diekspor.
- **Laporan Tahunan:** Proses menjalankan bulan Belum/Berubah; bertanda DRAFT sampai 12 bulan Final. Rekon Fiskal dan
  CALK hanya Tahunan.
- **Tab laporan yang belum tampil di aplikasi:** Mutasi Stok, Mutasi Bahan Baku, Produksi (WIP), Mutasi Barang Jadi,
  Daftar Proyek.
- **Upload campuran:** tiap baris punya Tujuan (sudah tercatat, pelunasan, Register Jual/Beli, pindahan kas↔bank,
  kas/bank biasa). Usulan otomatis, admin yang memutuskan.
- **Import Excel:** kolom tak dikenal dipetakan AI sekali per file; data dasar juga bisa diimport.
- **Vendor AI:** OCR punya cadangan multi-penyedia (sudah ada).

## Urutan kerja
Tiap tahap selesai, dites (`node --test tests/`), dan dilihat di `/dev` sebelum lanjut. Karena halaman lama dan baru
tidak bisa terbit setengah-setengah, `/exec` baru diterbitkan setelah tahap 2 selesai.

1. Kerangka: sidebar, routing bernama, gaya dan komponen bersama.
2. Pindahkan halaman yang fungsinya sudah ada: Masuk, Klien, Input Transaksi, Laporan + Proses, Koreksi Fiskal,
   Master COA, Kelola User.
3. Data Dasar dan Master Barang.
4. Penyesuaian Tax Plan.
5. Upload rekening koran/Import data dasar.
6. Pembanding tahun dan tab laporan tambahan.
7. Dashboard, Profil Saya, Lupa PIN, upload massal COA.

## Pengujian dan keamanan data
- Kerja di cabang git terpisah. `clasp push` hanya ke `/dev`; versi staf berubah hanya lewat Deploy → Manage
  deployments, dan bisa dikembalikan dari menu yang sama.
- `/dev` memakai data yang sama dengan versi staf: uji hanya dengan klien dummy.
- Perlu dari pemilik: contoh Excel, PDF, dan foto asli.

## Keputusan pemilik (17 Des 2026)
1. **Simpan di Tax Plan** mengunci seluruh 12 bulan tahun itu (sama dengan Final lalu Kunci setahun).
2. **Terbit bertahap:** setelah tahap 2 staf menerima tampilan baru; fitur yang belum jadi disembunyikan.

## Tampilan Staff (keputusan pemilik 17 Des 2026)
- **Menu** sama dengan Super Admin, kecuali Kelola User.
- **Dashboard** sama, tetapi hanya klien yang dia pegang, tanpa kartu User aktif dan saringan PIC.
- **Master COA:** Staff hanya melihat ("Daftar COA"). Super Admin bisa memberi atau mencabut izin edit Master COA per
  Staff di Pengaturan → Master COA → Edit COA. Perubahan izin tercatat di log.
- **Master Barang:** Staff bisa edit, hanya untuk klien yang dia pegang.
- **Barang dari register:** di Register Beli/Jual barang dipilih dari Master Barang atau diketik baru. Barang baru
  otomatis ditambahkan ke Master Barang saat transaksi disimpan (kode otomatis, ditandai, data awal dilengkapi nanti).
  Tidak wajib mengisi Master Barang dulu. Server baru: buat barang dari register.
- **Profil Saya** sama; "Klien yang dipegang" punya tombol Lihat detail: Klien, Tahun, Sejak, Riwayat PIC (hanya lihat).
- **Riwayat PIC** (Super Admin di Penugasan klien, Staff di Profil): siapa saja PIC sebelumnya, bulan-tahun mulai dan
  sampai, dan lamanya. Server baru: baca riwayat PIC (pemindahan PIC sudah dicatat).

## Warna (dari logo TM Consultant)
Navy `#003C6B`, biru tengah `#004D85` (tombol utama), biru `#114FA2`, silver `#B2B5B8`, latar `#F2F5F8`,
sidebar `#002B4E` dengan logo putih. Huruf IBM Plex Sans. Kuning = ada perubahan, merah = dobel, hijau = cocok.

## Diserahkan ke pembangun
Nama file, bentuk routing, tata letak penyimpanan token reset PIN, angka "sebelum" dan log perubahan.
