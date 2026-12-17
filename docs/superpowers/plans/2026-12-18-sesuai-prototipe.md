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
(diisi tiap langkah)
