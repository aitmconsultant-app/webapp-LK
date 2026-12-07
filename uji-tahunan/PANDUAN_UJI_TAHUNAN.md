# Tahap 1.10 — Uji menyeluruh: PT Dummy Dagang 2026

Dataset: **190 bukti** (186 aktif, 4 batal) → 423 baris input.
| Tab | Bukti | Baris |
|---|---|---|
| KAS | 27 | 66 |
| BANK | 66 | 170 |
| JM (manual) | 16 | 34 |
| Register Beli | 31 | 55 |
| Register Jual | 50 | 98 |

Saldo awal 1 Jan 2026: Kas 15 jt, Bank 400 jt, Piutang 30 jt, Persediaan 30,2 jt (4 barang), Inventaris 24 jt (akum 6 jt),
Hutang 20 jt, Modal 200 jt, Saldo laba 273,2 jt. Akun baru: 1160 Uang Muka Pembelian, 3345 Uang Muka Penjualan.

## Kasus sulit yang ada di dataset
| Kasus | Di mana |
|---|---|
| Retur penjualan (barang rusak, tidak kembali ke stok) | JM 31 Mar: D 5502 + D 3394 / K 1130; pelunasan April dikurangi retur |
| Retur pembelian (barang dikembalikan) | JM 28 Jun: D 3331 / K 1151 + K 1152 (register tidak menerima qty negatif) |
| Uang muka penjualan | BANK 10 Apr (K 3345) → invoice Kredit 30 Apr → JM kompensasi → BANK pelunasan sisa 15 Mei |
| Uang muka pembelian | BANK 5 Jul (D 1160) → register Kredit 31 Jul → JM kompensasi → BANK pelunasan 20 Agu |
| PPN | semua register 11%; kompensasi PPN masa di JM tiap akhir bulan + setor kurang bayar via BANK |
| PPh 22 pembelian (impor kopi) | Register Beli Jan/Apr/Jul/Okt, 2,5% DPP, cara Bank |
| PPh 22 dipungut pembeli BUMN | Register Jual bulan genap, 1,5% DPP, No. Bukpot terisi |
| Pembelian aset & penyusutan | Mobil box 180 jt (30 Apr), laptop 15 jt (30 Sep), inventaris lama dari 2025 |
| Tanggal terakhir bulan | penjualan ke-4 tiap bulan, gaji, jasa giro, beli aset, PPh badan 31 Des |
| Dibatalkan | KAS 11 Feb (salah input 9.999.000), invoice 20 Jun (500 minyak), edit BANK 12 Agu (sewa 3,5 jt → 3 jt), edit Register Beli 8 Okt (qty 3000 → 300) |
| Ayat silang | tarik tunai Jan & Jul: BANK D 1109 + KAS K 1109 (harus nol di neraca) |

## Langkah uji
1. `clasp push` (ikut `src/DataUji.js` dan `src/DataUjiData.js`).
2. WebApp → Klien → buat klien baru: nama persis **PT Dummy Dagang**, jenis Dagang, tahun 2026.
3. Editor Apps Script → jalankan `isiDataUji`. Log harus menyebut KAS 66, BANK 170, JM 34, REGISTER_BELI 55, REGISTER_JUAL 98.
   Fungsi menolak jalan bila tab input klien sudah berisi data.
4. WebApp → Proses: **Proses Bulan** Januari s.d. Desember (harus berurutan), lalu **Buat jurnal penyesuaian** Januari s.d. Desember.
   Tidak boleh ada error "Stok minus".
5. WebApp → Laporan → Tahunan. Cocokkan dengan tabel di bawah.
6. Export Excel: Tahunan (CALK ikut) dan Maret / Bulan ini (CALK tidak ikut). Buka file, cek angka sama dan tidak ada `#REF!`.
7. Uji input langsung (opsional): batalkan satu bukti dari WebApp, buka halaman Proses → bulan itu harus berstatus
   "Ada perubahan setelah diproses"; proses ulang bulan itu dan bulan-bulan sesudahnya.

## Angka harapan (Tahunan 2026)
Dihitung independen di Python (`buat_dataset_dagang.py`) dan sudah dicocokkan dengan rumus template lewat LibreOffice
(`cek_dataset_dagang.py`: 23/23 cocok, 0 sel error). Bila WebApp berbeda, berarti ada bug di Proses.js atau di data yang termuat.

| Laporan | Item | Nilai |
|---|---|---|
| LABA_RUGI | Penjualan bersih | 721.535.000 (hasil penjualan 721.680.000 − retur 145.000) |
| | Beban pokok penjualan | 524.400.260 |
| | Laba kotor | 197.134.740 |
| | Jumlah beban usaha | 152.405.000 (termasuk penyusutan 24.125.000) |
| | Laba usaha | 44.729.740 |
| | Pendapatan lain (jasa giro) | 1.020.000 |
| | Laba sebelum pajak | 45.749.740 |
| | Taksiran PPh badan (11%) | 5.032.471 |
| | Laba bersih | 40.717.269 |
| NERACA | Kas & setara kas | 228.155.725 (Kas 61.812.500 + Bank 166.343.225) |
| | Ayat silang | 0 |
| | Piutang usaha | 61.803.750 |
| | Piutang lainnya (uang muka pembelian) | 0 |
| | Pajak dibayar dimuka | 20.752.025 (PPh 22 1.549.875 + PPN masukan 19.202.150) |
| | Persediaan | 70.659.740 |
| | Harga perolehan aset tetap | 219.000.000 |
| | Akumulasi penyusutan | (30.125.000) |
| | Total aktiva = total kewajiban & ekuitas | 570.246.240 |
| | Hutang usaha | 39.460.500 |
| | Hutang pajak | 16.868.471 (PPN 11.836.000 + PPh 29 5.032.471) |
| | Hutang lainnya (uang muka penjualan) | 0 |
| ASET_TETAP | Penyusutan setahun | 24.125.000 (mobil 16.875.000 = 1.875.000 × 9 bln; inventaris 7.250.000) |
| MUTASI_STOK Des | Qty / nilai akhir | BRG-001 480 / 29.352.147 · BRG-002 150 / 4.918.293 · BRG-003 1.480 / 21.362.462 · BRG-004 1.380 / 14.096.838 · BRG-005 80 / 2.160.000 |

CEK_KESEHATAN: 13 HIJAU, **1 MERAH yang memang diharapkan** (lihat temuan 1).

## Temuan dari uji
1. **Retur pembelian merusak rekonsiliasi persediaan.** Register Beli tidak menerima qty negatif, jadi retur dicatat lewat JM (K 1151).
   Akibatnya:
   - pemeriksaan "Total HPP di sheet HPP = 5511" MERAH: 525.630.260 vs 524.400.260, selisih 1.230.000 = DPP retur;
   - persediaan di buku besar 70.659.740 vs MUTASI_STOK 71.889.740, dan harga rata-rata bulan berikutnya ikut memuat barang yang sudah dikembalikan.
   Perlu fitur retur di register (baris retur dengan qty keluar dari stok) sebelum dipakai klien sungguhan.
2. **Retur penjualan yang barangnya kembali ke stok belum bisa dicatat.** Dataset memakai retur barang rusak (tidak kembali ke stok)
   yang sudah didukung. Retur yang barangnya kembali ke stok butuh fitur yang sama dengan temuan 1.

## Membuat ulang
```bash
cd uji-tahunan && python3 buat_dataset_dagang.py && python3 cek_dataset_dagang.py
```
`Dagang_TAHUNAN_TEST.xlsx` (template + data + jurnal AUTO hasil simulasi) dibuat ulang setiap kali dan tidak di-commit.
