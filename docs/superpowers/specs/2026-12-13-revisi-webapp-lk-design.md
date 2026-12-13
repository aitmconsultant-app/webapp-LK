# Revisi WebApp LK — daftar yang disetujui (13 Des 2026)

Tujuan: laporan bisa disesuaikan ke tax plan lewat data dasarnya, semua edit lewat web (tanpa menyentuh Google Sheet),
upload dokumen membaca semua transaksi, dan tata letak menu lebih mudah dipakai. Urutan kerja: wireframe kasar di
Figma → pemilik mengedit → UI rapi → implementasi per halaman.

## 1. Laporan
- **Format dua kolom tetap**: bulan ini + akumulasi Januari s.d. bulan ini (Laba Rugi, HPP, Beban, Mutasi Kas, Ekuitas).
- **Perbandingan tahun (baru)**: pilihan jumlah pembanding Tidak / 1 / 2 / 3. Tiap kolom pembanding punya pilihan tahun
  sendiri: hanya tahun sebelum tahun utama yang ada di aplikasi (klien sama = NPWP sama), ketiganya berbeda.
  Isian awal = tahun terdekat berurutan (2025 → 2024, 2023, 2022), bisa diganti bebas (mis. 2024, 2021, 2020).
  Tiap tahun: kolom angka + kolom % terhadap penjualan. Hanya tampil di web, **tidak dicetak**.
  Baris yang tidak ada padanannya di tahun itu (jenis usaha beda) dibiarkan kosong.
- **Proses digabung ke Laporan**: pilih klien, tahun, bulan/Tahunan → tombol **Proses** (Proses Bulan + jurnal
  penyesuaian) → status (Belum diproses / Sudah diproses / Ada perubahan setelah diproses) → Tampilkan → Export →
  **Final / Kunci**. Menu Proses terpisah dihapus.
- **Alur resmi**: input sepanjang bulan → akhir bulan Proses → cek laporan → Final → Locked. Tahunan setelah 12 bulan Final.

## 2. Tax Plan
- **Koreksi Fiskal tetap ada** seperti sekarang.
- **Penyesuaian Tax Plan (baru)**: Mulai (simpan angka "sebelum": penjualan, HPP, laba, PPh) → admin edit register/data
  dasar lewat web (file asli klien, edit lama tercatat Batal + log) → Proses ulang → Bandingkan sebelum vs sesudah →
  Final/Kunci. Kotak **Target Tax Plan** disediakan tapi belum aktif sampai format tax plan baku.

## 3. Data Dasar (menu baru, semua lewat web)
Tab: Saldo Awal, Master Barang, Aset Tetap, Jadwal Penyesuaian. Aturan:
- Saldo Awal hanya bisa diubah selama Januari belum Locked.
- Perubahan tidak boleh menyentuh bulan Locked; bulan yang sudah diproses jadi "Ada perubahan setelah diproses".
- Master Barang tidak dihapus, hanya dinonaktifkan.
- Kolom rumus template tidak pernah ditimpa; batas baris template dihormati (Master Barang s.d. baris 500).
Pola kode sama dengan Input Transaksi: validasi di server, edit = tandai Batal, catat log, tolak bulan Locked.

## 4. Upload dokumen (PDF / JPG / PNG) dan Import Excel
- **Nota/faktur/kwitansi/struk**: tetap satu dokumen = satu transaksi.
- **Rekening koran & buku kas (baru)**: dibaca per baris (tanggal, keterangan, nominal, debet/kredit) + saldo awal/akhir.
  Dicek otomatis: saldo awal + mutasi masuk − mutasi keluar = saldo akhir, dan jumlah baris sesuai ringkasan dokumen.
  Penyebab masalah sekarang: skema OCR hanya punya satu tanggal/nomor/total, jadi AI mengambil saldo akhir.
- **Data dasar** juga bisa diupload (daftar aset, neraca tahun lalu untuk saldo awal, daftar barang, jadwal penyesuaian)
  → draft di menu Data Dasar.
- **Import Excel** ditambah data dasar dan diuji dengan file Excel nyata dari pemilik.
- **Transaksi campuran dalam satu dokumen**: tiap baris diberi tujuan usulan, admin bisa mengganti:
  1. Sudah tercatat / cocok (mis. penjualan di register bercara bayar Bank) → tidak dicatat lagi.
  2. Pelunasan piutang/hutang → BANK/KAS lawan Piutang/Hutang.
  3. Penjualan/pembelian yang belum tercatat → draft **Register** (bukan langsung BANK), agar stok, HPP, PPN terhitung.
  4. Transaksi kas/bank biasa (adm, bunga, pajak bunga, gaji, prive/modal) → BANK/KAS dengan akun lawan.
  Setoran tunai (kas → bank) dicatat di satu tempat saja. Satu dokumen bisa menghasilkan draft di beberapa tab,
  semua tertaut ke file sumber. Pencocokan otomatis (nominal, tanggal, pihak) hanya usulan.

## 5. Navigasi (usulan untuk wireframe)
Beranda · Klien · Input (Transaksi, Upload Dokumen, Import Excel) · Data Dasar · Laporan · Tax Plan (Penyesuaian
Tax Plan, Koreksi Fiskal) · Pengaturan (Master COA, Kelola User).

## 6. Cara aman mengerjakan
Cabang git terpisah, satu halaman/menu per langkah, ID elemen & nama fungsi server dipertahankan, tes otomatis
(`npm test`) tiap langkah, `clasp push` hanya ke /dev. Staf (link /exec) baru menerima setelah pemilik menerbitkan versi
baru di Deploy → Manage deployments; kembali ke versi lama dari menu yang sama bila ada masalah.

## Pendekatan yang dipertimbangkan
- Penyesuaian Tax Plan: edit di salinan file (aman tapi semua halaman input harus bisa menulis ke salinan — rumit) vs
  edit file asli + simpan angka "sebelum" (dipilih: edit lama sudah tercatat, cukup satu fitur baru).
- Pembanding tahun: input manual tahun lama vs hanya dari aplikasi (dipilih pemilik: hanya dari aplikasi).

## Belum diputuskan / untuk pembangun
- Contoh file Excel, PDF, dan foto asli dari pemilik untuk pengujian upload & import.
- Rekening koran panjang mungkin perlu dibaca per beberapa halaman.
