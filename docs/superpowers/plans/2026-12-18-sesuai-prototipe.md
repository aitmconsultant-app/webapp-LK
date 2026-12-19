# Menyamakan aplikasi dengan prototipe terakhir (18 Des 2026)

Acuan: `wireframe-revisi/hifi.html` (artifact 7RNAMx6V8n8ZzjGhxqxUCV) dan spesifikasi `docs/superpowers/specs/2026-12-17-revisi-webapp-lk-design.md`.
Dikerjakan tanpa pemilik (pemilik tidur): satu langkah = satu commit, tes `node` lulus, dicek di pratinjau lokal, lalu `clasp push` ke `/dev`.

## Aturan aman (berlaku semua langkah)
- `clasp push` hanya ke `/dev`. `/exec` tidak disentuh. Tidak ada `git push`.
- Uji di `/dev` hanya dengan klien **dummy**. Tidak membuat/menghapus klien, tidak mengubah user asli.
- Nama fungsi server lama tidak diubah. Cek hak akses tetap di server. Edit data = Batal + log; bulan Locked ditolak.
- Kolom baru di sheet USERS hanya ditambahkan di **ujung kanan** (data lama tidak bergeser).
- Fitur yang belum jadi tidak dimunculkan di menu (keputusan pemilik: fitur setengah jadi disembunyikan).
- Butuh izin baru Google (mis. kirim email untuk Lupa PIN) = berhenti dan tanyakan pemilik.

## Selisih dan urutan (paling aman dulu)
1. **Sidebar & profil:** kartu profil (inisial, nama, email · role) membuka Profil Saya; avatar di topbar HP.
2. **Dashboard:** sapaan + tanggal, 4 angka (Klien aktif, Laporan selesai 1 tahun, Perlu proses ulang, User aktif khusus
   Super Admin), Klien per bidang usaha, Progress laporan 12 bulan (saring PIC, Super Admin saja), Perlu tindakan.
   Server: `ringkasanKlien` + jumlah bulan Final; baru `ringkasanDashboard` (PIC per klien, user aktif).
3. **Profil Saya:** lihat, edit nama & No. HP, ganti PIN (PIN lama wajib), masuk terakhir, PIN terakhir diganti;
   Staff: Klien yang dipegang → Lihat detail (Klien, Tahun, Sejak, Riwayat PIC). Server baru: `profilSaya`,
   `simpanProfilSaya`, `gantiPinSaya`; kolom USERS baru `No_HP`, `Masuk_Terakhir`, `PIN_Diganti`.
4. **Kelola User:** kartu jumlah User/Klien, Riwayat PIC dengan bulan-tahun mulai–sampai dan lamanya.
5. **Master COA:** izin edit Master COA per Staff (Super Admin), Staff tanpa izin hanya lihat. Upload massal COA.
6. **Master Barang** (menu baru Pengaturan): daftar per klien DAGANG/MANUFAKTUR, tambah/edit/nonaktifkan, maks. 499.
   Lalu barang baru dari Register Beli/Jual otomatis masuk Master Barang.
7. **Laporan:** status per bulan sebagai chip, pembanding tahun, tab laporan tambahan.
8. **Data Dasar** (Saldo Awal, Aset Tetap, Jadwal Penyesuaian), **Tax Plan**, **Lupa PIN**: paling berat; dikerjakan
   setelah 1–7, masing-masing dengan rencana kecil sendiri.

## Catatan keputusan
- Dashboard: "Tertinggal" = bulan yang sudah lewat (bulan berjalan tidak dihitung) dikurangi bulan Final/Locked berurutan dari Januari.
  Perlu proses ulang = bulan berstatus "Ada perubahan setelah diproses". Staff: tanpa User aktif & saringan PIC.
- Profil Saya: dibuka dari kartu profil (sidebar) / avatar (HP), tidak ada di menu. Pemilik tidak punya baris USERS:
  profilnya hanya lihat, tanpa Ganti PIN. Ganti PIN memakai gantiPin lama (PIN lama wajib) dan memberi sesi baru.
- Riwayat PIC: "Lama" menghitung bulan mulai dan bulan selesai. Staff melihat nama PIC sebelumnya (tanpa email).
- Kelola User: Super Admin bisa ubah nama user; Nonaktifkan/Aktifkan dari Daftar user (simpanUser yang sama).
- Izin edit Master COA per Staff disimpan di USERS kolom 13–14 (ujung kanan), tercatat di _LOG. Tombol Edit COA juga
  tampil untuk Staff bila akses "tambah akun ke COA klien" dibuka, karena kartu itu ada di halaman Edit COA.
- Temuan saat bekerja: nama fungsi global bentrok (validasiProfil_ baru vs profil klien; angka_ lama di LaporanAkhir
  tertimpa versi Transaksi). Diperbaiki + tes namaGlobal.test.js supaya tidak terulang.
- Master Barang: kode terkunci setelah dibuat (dipakai rumus register). Jenis item MANUFAKTUR: "Bahan baku"/"Barang jadi".
  Upload massal & Unduh format Master Barang sudah ada (19 Des): tombol "Upload massal" di halaman, kode yang sudah ada tidak disimpan,
  satu baris salah = tidak ada yang disimpan. Belum diuji di `/dev` (butuh login Google; Unduh format & baca .xlsx memakai Drive).
- Lupa PIN (disetujui pemilik): kode 6 digit lewat email, bukan link seperti di prototipe. Link akan membuka URL /exec
  (versi lama) saat diuji di /dev; kode juga aman dari pemindai link email. Kode berlaku 30 menit, sekali pakai, maks 5x salah,
  jeda 5 menit per email, pesan sama walau email tidak terdaftar. Pemilik (tanpa baris USERS) tetap masuk dengan akun Google.
- **Pembanding tahun:** hanya untuk Periode Tahunan dan tab Laba Rugi (sesuai prototipe). Sumbernya klien dengan NPWP sama (angka saja dibandingkan) dan tahun lebih awal yang boleh dibuka user. File tahun lain dibuka dengan PROFIL B16:B17 diset Tahunan/Dua Kolom sementara lalu dikembalikan. Kolom tahun lain dan % hanya di web, tidak ikut Export.
- **Tax Plan:** catatan disimpan di _CONFIG klien (kunci TAXPLAN, JSON). "Perubahan sejak Mulai" dibaca dari _LOG (tanpa export, proses, status periode). Simpan = angka sesudah dibekukan + bulan Draft/Preview dijadikan **Final** (bukan Locked, agar Koreksi Fiskal yang mengunci bulan tetap bisa jalan). Setelah Simpan, Mulai ulang hanya Super Admin. Kartu Target Tax Plan tampil nonaktif.
- **Input Transaksi:** tab dipisah jadi Input manual / Upload Dokumen / Import Excel. Kedua tab pertama memakai form & data klien yang sama
  (isi dipindah ke tab yang dipilih). Upload selalu lewat antrean "2. Periksa Input" (1 dokumen pun), dengan Tandai semua.
  Pilihan "Opsi input" dihapus (PDF/JPG/PNG sekaligus; Excel di tabnya sendiri). "Ambil foto": 1 foto = 1 dokumen
  (gabung beberapa foto jadi satu dokumen belum didukung OCR). Tombol "Periksa ulang dobel" dihapus: dobel dicek otomatis,
  nomor bukti sama ditolak server. Periksa Input berupa kartu per dokumen (Buka semua / Sembunyikan semua).
  Satu kartu diedit memakai form yang sama; kartu lain yang terbuka tampil ringkas dengan tombol Ubah (form tidak digandakan).
  Rekening koran: lihat catatan "Rekening koran" di bawah.
- **Koreksi Fiskal (prototipe):** tabel berisi satu baris tetap per jenis (Omzet, Beban, HPP, Taksiran PPh Badan, Lainnya) dengan kolom Koreksi | Nilai (+/−) | Akun debet | Akun kredit | Alasan.
  Hanya baris yang nilainya diisi yang dikirim ke server. "+ Tambah baris" menambah baris bebas bila satu jenis dipakai lebih dari sekali.
  Tombol Simulasi dan Terapkan & Kunci berdampingan; Terapkan aktif hanya setelah Simulasi berhasil dan nonaktif lagi bila isian diubah. Keterangan panjang jadi tooltip (i).
- **Tooltip (i) sesuai daftar revisi:** Laporan (Pembanding, Tab laporan), Tax Plan (langkah 1–4, hover "5 Simpan"), hover menu Penyesuaian Tax Plan / Koreksi Fiskal.
  Penyesuaian di aplikasi berupa dua item menu (bukan tab), jadi keterangan hover dipasang di item menu itu. Helper `infoHtml` + `pasangSemuaInfo` di Index.html.
- **Rekening koran (Upload Dokumen, Jenis input BANK):** 1 baris mutasi = 1 kartu, server `ocrRekening` (src/RekeningKoran.js).
  Keputusan pemilik: Penjualan/Pembelian baru = kartu berubah jadi form Register Jual/Beli (cara bayar Bank, barang & qty diisi admin);
  akun bank dicocokkan otomatis (4 digit no. rekening / nama bank di nama akun COA; satu-satunya akun bank = pasti), selain itu kuning.
  Usulan Tujuan: Sudah tercatat (KAS/BANK/JM yang menyentuh akun bank, atau register cara bayar Bank; nilai sama, tanggal ±3 hari),
  Pindahan kas↔bank (kata setor/tarik tunai), Pelunasan piutang/hutang (register Kredit nilai sama, termasuk nilai setelah PPh 22), selain itu Kas/bank biasa
  (akun lawan dari riwayat pihak, atau kata kunci uraian = kuning). "Sudah tercatat" tidak bisa disimpan. No. bukti otomatis RK-MMDD-nn.
  Cek saldo (awal + masuk − keluar = akhir) dan saldo berjalan per baris. Kartu 20 per halaman. Batas cekDobel dinaikkan ke 500 draft.
  Rekening koran PDF >5 halaman dibaca bertahap (19 Des): `ocrRekening` menghitung halaman dari isi PDF (`hitungHalamanPdf_`; PDF terkompres
  = tidak terbaca = dibaca utuh seperti dulu), browser memanggil per 5 halaman (1 kuota AI per bagian, kuota dicek di awal, progres tampil di kartu),
  lalu `susunRekening` menggabung. Bagian dibaca AI dari PDF utuh dengan perintah "hanya halaman X–Y" (tanpa pustaka pemecah PDF). Belum diuji di `/dev`.
  Belum: register cara bayar Bank tetap diposting Proses ke 1111.
- **Rekening koran dikenali otomatis (cfa889e):** Jenis input bawaan KAS membuat rekening koran dibaca sebagai satu nota.
  OCR nota kini punya jenis_dokumen `rekening_koran`; bila terdeteksi di Upload Dokumen, dokumen dibaca ulang per baris
  (biaya: 2 kuota AI dan 2 salinan file di Drive). Pilih Jenis input BANK sebelum Import supaya hemat.

- **Tujuan di Import Excel (19 Des):** hanya bukti tab BANK dengan 2 baris (satu akun bank + satu akun lawan) yang punya dropdown Tujuan
  (mesin sama dengan rekening koran, `tujuanImport_` di RekeningKoran.js). Tujuan awal = isi file apa adanya (Kas/bank biasa), atau
  Sudah tercatat (tidak bisa dicentang) bila nilai & tanggalnya sudah ada di buku; usulan lain (Pelunasan, dst.) hanya tampil sebagai petunjuk.
  Ganti Tujuan mengganti isi bukti (No. bukti, uraian, catatan, pihak tetap dari file); Penjualan/Pembelian baru jadi form Register,
  barang diisi admin. Tab KAS/JM, bukti >2 baris, dan bukti ke-301 dst. tidak diberi Tujuan. Belum diuji di `/dev`.

- **Tooltip (i) semua halaman (19 Des):** Masuk/Lupa PIN/Ganti PIN, Dashboard, Profil Saya, Klien, Master COA, Master Barang, Kelola User, Data Dasar
  kini punya (i) sesuai hifi.html. Teks Lupa PIN disesuaikan dengan kode 6 digit (bukan link). Audit 19 Des: selisih yang masih ada = Data Dasar belum
  punya Upload dokumen/Import Excel untuk aset & data dasar (SUDAH, lihat bawah); Aset Tetap memakai Tarif/th (template), bukan Umur/Metode/Status; Master Barang bertombol teks, bukan ikon.

- **Data Dasar Import Excel & Upload dokumen (19 Des):** tiap tab (Saldo Awal, Aset Tetap, Jadwal Penyesuaian) punya Import Excel (.xlsx/.csv) + Unduh format.
  Aset & Jadwal: Periksa Input (merah = kode aset / uraian+bulan sudah ada, tidak dicentang), Simpan yang dicentang = semua atau tidak sama sekali,
  bulan Locked ditolak (bulanBerubah_ + wajibTerbuka_), satu baris _LOG. Saldo Awal: file hanya mengisi tabel (belum tersimpan sampai Simpan saldo awal),
  kode tak dikenal dilewati. Upload dokumen (tab Aset): ocrNota membaca faktur -> mengisi form Tambah aset (nama, tanggal, harga); admin melengkapi
  kelompok/tarif/akun. Memakai 1 kuota AI + 1 salinan file di Drive. Belum diuji di `/dev`. Master Barang tetap di Pengaturan.

## Status untuk chat berikutnya (18 Des 2026, branch `tahap-1-2-kerangka`, commit terakhir cfa889e)
Sudah di `/dev` (clasp push). 19 Des atas permintaan pemilik: branch di-`git push` ke origin dan `/exec` di-deploy ke V35 (dari V34).
- Selesai: langkah 1–8 di atas, Upload Dokumen kartu per dokumen, Koreksi Fiskal, tooltip (i), rekening koran per baris.
- Rekening koran sudah dicoba di `/dev` dengan PDF BCA asli Feb 2021 (klien Mentari Terbit, **tidak disimpan**):
  10 kartu, cek saldo cocok, usulan Tujuan sesuai, akun bank "belum pasti" karena nama akun COA tidak memuat BCA/no. rekening.
- Belum diuji di `/dev`: menyimpan kartu rekening koran ke sheet, dan usulan "Sudah tercatat". Pakai file
  `uji-rekening/rekkor-uji-des2026.pdf` (10 mutasi Des 2026, cocok dengan data klien **dummy**; tidak di-commit).
  Hasil yang diharapkan: cek saldo 150.000.000 + 60.483.500 − 40.296.500 = 170.187.000; 6 baris "Sudah tercatat"
  (INV-047, BK-036, BK-035, BM-033, BM-035, BK-037), 28/12 Retail Jaya = Pelunasan piutang INV-046, setoran tunai = Pindahan kas → bank.
- Kandidat gap berikutnya (cek dulu terhadap `wireframe-revisi/hifi.html`): — (semua kandidat gap sudah dikerjakan).
- Masih menunggu pemilik: jalankan `izinkanEmailLupaPin` sekali di editor Apps Script; ganti PIN sementara Super Admin.
- Pratinjau lokal: lihat `alat-uji/README.md`.
