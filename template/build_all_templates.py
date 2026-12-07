"""Generator Modular Template v2 untuk webapp-LK:
1. Modul_Dagang.xlsx
2. Modul_Jasa.xlsx
3. Modul_Manufaktur.xlsx

Semua varian mewarisi struktur bersih v2:
- 0 merged cells
- 0 data klien lama
- Struktur kolom seragam untuk KAS, BANK, JM
- 100% rumus kompatibel Excel & Google Sheets
- Pewarnaan tab per kelompok (MASTER, INPUT, PROSES, LAPORAN, SISTEM)
"""

from __future__ import annotations

import os
import re
import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

TAB_COLORS = {
    "MASTER": "FFD966",
    "INPUT": "9FC5E8",
    "PROSES": "B6D7A8",
    "LAPORAN": "F9CB9C",
    "SISTEM": "D9D9D9",
}

FONT_FAMILY = "Calibri"
FONT_TITLE = Font(name=FONT_FAMILY, size=12, bold=True, color="1F2937")
FONT_SUBTITLE = Font(name=FONT_FAMILY, size=10, italic=True, color="4B5563")
FONT_HEADER = Font(name=FONT_FAMILY, size=10, bold=True, color="FFFFFF")
FONT_SECTION = Font(name=FONT_FAMILY, size=10, bold=True, color="1E3A5F")
FONT_BODY = Font(name=FONT_FAMILY, size=10, bold=False, color="111827")
FONT_BOLD = Font(name=FONT_FAMILY, size=10, bold=True, color="111827")

FILL_HEADER = PatternFill("solid", fgColor="1E3A5F")
FILL_SECTION = PatternFill("solid", fgColor="E5E7EB")
FILL_TOTAL = PatternFill("solid", fgColor="F3F4F6")
FILL_INPUT = PatternFill("solid", fgColor="EFF6FF")

THIN_SIDE = Side(style="thin", color="D1D5DB")
MED_TOP = Side(style="thin", color="374151")
DOUBLE_BOTTOM = Side(style="double", color="374151")

BORDER_DATA = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
BORDER_TOTAL = Border(top=MED_TOP, bottom=DOUBLE_BOTTOM, left=THIN_SIDE, right=THIN_SIDE)

FMT_NUM = "#,##0;(#,##0);\"-\""
FMT_DEC = "#,##0.00;(#,##0.00);\"-\""
FMT_PCT = "0.00%"
FMT_DATE = "yyyy-mm-dd"

COA_MAX_ROW = 200
INPUT_MAX_ROW = 3000
BARANG_MAX_ROW = 500
ASET_MAX_ROW = 200
STOK_MAX_ROW = 2000
PROYEK_MAX_ROW = 500
WIP_MAX_ROW = 500


# ==============================================================================
# DAFTAR COA PER VARIAN
# ==============================================================================
BASE_ASET_KEWAJIBAN_EKUITAS = [
    ("1101", "KAS", "Aset Lancar", "Kas & Setara Kas", "D", "Kas tunai operasional"),
    ("1109", "AYAT SILANG", "Aset Lancar", "Ayat Silang", "D", "Akun perantara mutasi kas/bank"),
    ("1111", "BANK UTAMA (IDR)", "Aset Lancar", "Kas & Setara Kas", "D", "Rekening bank utama"),
    ("1112", "BANK KEDUA (IDR/VALAS)", "Aset Lancar", "Kas & Setara Kas", "D", "Rekening bank kedua"),
    ("1130", "PIUTANG USAHA", "Aset Lancar", "Piutang Usaha", "D", "Piutang usaha customer"),
    ("1131", "PIUTANG USAHA (HUB ISTIMEWA)", "Aset Lancar", "Piutang Usaha", "D", "Piutang pihak berelasi"),
    ("1141", "PIUTANG DIREKSI", "Aset Lancar", "Piutang Lainnya", "D", "Piutang kepada direksi"),
    ("1142", "PIUTANG KARYAWAN", "Aset Lancar", "Piutang Lainnya", "D", "Kasbon/piutang karyawan"),
    ("1143", "PIUTANG PIHAK III", "Aset Lancar", "Piutang Lainnya", "D", "Piutang pihak ketiga lainnya"),
    ("1147", "PIUTANG PPH PASAL 22", "Aset Lancar", "Pajak Dibayar Dimuka", "D", "Kredit pajak PPh 22 dipungut"),
    ("1149", "PIUTANG PPH PASAL 23", "Aset Lancar", "Pajak Dibayar Dimuka", "D", "Kredit pajak PPh 23 dipotong"),
    ("1150", "PPH PASAL 25 DIBAYAR DIMUKA", "Aset Lancar", "Pajak Dibayar Dimuka", "D", "Angsuran PPh 25 tahun berjalan"),
    ("1152", "PPN MASUKAN", "Aset Lancar", "Pajak Dibayar Dimuka", "D", "PPN masukan yang dapat dikreditkan"),
]

INVENTORY_DAGANG = [
    ("1151", "PERSEDIAAN BARANG DAGANG", "Aset Lancar", "Persediaan", "D", "Persediaan barang dagangan"),
]

INVENTORY_MANUFAKTUR = [
    ("1151", "PERSEDIAAN BAHAN BAKU", "Aset Lancar", "Persediaan Bahan Baku", "D", "Persediaan bahan baku produksi"),
    ("1153", "PERSEDIAAN BARANG DALAM PROSES (WIP)", "Aset Lancar", "Persediaan WIP", "D", "Persediaan barang setengah jadi"),
    ("1154", "PERSEDIAAN BARANG JADI", "Aset Lancar", "Persediaan Barang Jadi", "D", "Persediaan produk siap jual"),
]

ASET_TETAP_COMMON = [
    ("2210", "TANAH", "Aset Tetap", "Aset Tetap", "D", "Harga perolehan tanah"),
    ("2220", "BANGUNAN", "Aset Tetap", "Aset Tetap", "D", "Harga perolehan bangunan"),
    ("2221", "AKUMULASI PENYUSUTAN BANGUNAN", "Aset Tetap", "Akumulasi Penyusutan", "K", "Akumulasi penyusutan bangunan"),
]

ASET_TETAP_MANUFAKTUR_EXTRA = [
    ("2225", "MESIN & PERALATAN PABRIK", "Aset Tetap", "Aset Tetap", "D", "Harga perolehan mesin produksi"),
    ("2226", "AKUMULASI PENYUSUTAN MESIN PABRIK", "Aset Tetap", "Akumulasi Penyusutan", "K", "Akumulasi penyusutan mesin pabrik"),
]

ASET_TETAP_TAIL = [
    ("2230", "KENDARAAN", "Aset Tetap", "Aset Tetap", "D", "Harga perolehan kendaraan"),
    ("2231", "AKUMULASI PENYUSUTAN KENDARAAN", "Aset Tetap", "Akumulasi Penyusutan", "K", "Akumulasi penyusutan kendaraan"),
    ("2240", "INVENTARIS KANTOR", "Aset Tetap", "Aset Tetap", "D", "Harga perolehan inventaris kantor"),
    ("2241", "AKUMULASI PENYUSUTAN INVENTARIS KANTOR", "Aset Tetap", "Akumulasi Penyusutan", "K", "Akumulasi penyusutan inventaris"),
    ("3331", "HUTANG USAHA", "Kewajiban Lancar", "Hutang Usaha", "K", "Hutang usaha supplier/vendor"),
    ("3341", "HUTANG DIREKSI", "Kewajiban Lancar", "Hutang Lainnya", "K", "Pinjaman dari direksi"),
    ("3344", "HUTANG BIAYA", "Kewajiban Lancar", "Hutang Lainnya", "K", "Biaya yang masih harus dibayar"),
    ("3391", "HUTANG PAJAK PPH PASAL 25", "Kewajiban Lancar", "Hutang Pajak", "K", "Hutang masa PPh 25"),
    ("3392", "HUTANG PAJAK PPH PASAL 29", "Kewajiban Lancar", "Hutang Pajak", "K", "Kurang bayar PPh Badan tahunan"),
    ("3393", "HUTANG PAJAK PPH PASAL 21", "Kewajiban Lancar", "Hutang Pajak", "K", "Potongan PPh 21 karyawan/jasa"),
    ("3394", "HUTANG PPN", "Kewajiban Lancar", "Hutang Pajak", "K", "PPN keluaran kurang bayar"),
    ("3395", "HUTANG PAJAK PPH PASAL 23", "Kewajiban Lancar", "Hutang Pajak", "K", "Potongan PPh 23"),
    ("3396", "HUTANG PAJAK PPH PASAL 4(2)", "Kewajiban Lancar", "Hutang Pajak", "K", "Potongan PPh Final"),
    ("4401", "MODAL DISETOR", "Ekuitas", "Modal", "K", "Modal awal / disetor pemilik"),
    ("4402", "TAMBAHAN MODAL", "Ekuitas", "Tambahan Modal", "K", "Tambahan modal disetor"),
    ("4410", "SALDO LABA", "Ekuitas", "Saldo Laba", "K", "Akumulasi laba ditahan tahun lalu"),
    ("4414", "TAKSIRAN PAJAK PENGHASILAN (PPH BADAN)", "Ekuitas", "Taksiran Pajak", "D", "Beban PPh Badan tahun berjalan"),
    ("4420", "PRIVE", "Ekuitas", "Prive", "D", "Pengambilan pribadi pemilik"),
]

REV_HPP_DAGANG = [
    ("5501", "HASIL PENJUALAN", "Pendapatan", "Penjualan", "K", "Pendapatan penjualan barang dagang"),
    ("5502", "RETUR & POTONGAN PENJUALAN", "Pendapatan", "Penjualan", "D", "Pengurang penjualan"),
    ("5511", "BEBAN POKOK PENJUALAN", "HPP", "HPP", "D", "Harga pokok barang terjual"),
]

REV_HPP_JASA = [
    ("5501", "PENDAPATAN JASA", "Pendapatan", "Penjualan", "K", "Pendapatan penyerahan jasa"),
    ("5502", "POTONGAN / DISKON JASA", "Pendapatan", "Penjualan", "D", "Pengurang pendapatan jasa"),
    ("5511", "BEBAN TENAGA AHLI / HONOR PROYEK", "Beban Langsung Jasa", "Beban Langsung", "D", "Honor tenaga ahli langsung proyek"),
    ("5512", "BEBAN BAHAN & ALAT PROYEK", "Beban Langsung Jasa", "Beban Langsung", "D", "Bahan habis pakai langsung proyek"),
    ("5513", "BEBAN SUBKONTRAKTOR & PROYEK LAINNYA", "Beban Langsung Jasa", "Beban Langsung", "D", "Jasa pihak ketiga / biaya langsung proyek"),
]

REV_HPP_MANUFAKTUR = [
    ("5501", "HASIL PENJUALAN BARANG JADI", "Pendapatan", "Penjualan", "K", "Pendapatan penjualan produk jadi"),
    ("5502", "RETUR & POTONGAN PENJUALAN", "Pendapatan", "Penjualan", "D", "Pengurang penjualan"),
    ("5521", "PEMAKAIAN BAHAN BAKU", "HPP Produksi", "Bahan Baku", "D", "Pemakaian bahan baku masuk produksi"),
    ("5522", "BIAYA TENAGA KERJA LANGSUNG (BTKL)", "HPP Produksi", "BTKL", "D", "Upah buruh/operator langsung produksi"),
    ("5531", "BOP - BAHAN PENOLONG", "HPP Produksi", "BOP", "D", "Overhead pabrik: bahan penolong"),
    ("5532", "BOP - LISTRIK, AIR & UTILITAS PABRIK", "HPP Produksi", "BOP", "D", "Overhead pabrik: utilitas pabrik"),
    ("5533", "BOP - PENYUSUTAN MESIN & PABRIK", "HPP Produksi", "BOP", "D", "Overhead pabrik: penyusutan mesin"),
    ("5534", "BOP - PEMELIHARAAN MESIN PABRIK", "HPP Produksi", "BOP", "D", "Overhead pabrik: servis mesin"),
    ("5535", "BOP - OVERHEAD PABRIK LAINNYA", "HPP Produksi", "BOP", "D", "Overhead pabrik tidak langsung lainnya"),
    ("5541", "PERUBAHAN PERSEDIAAN WIP (AWAL - AKHIR)", "HPP Produksi", "Penyesuaian WIP", "D", "Selisih WIP awal dikurangi WIP akhir"),
    ("5542", "PERUBAHAN PERSEDIAAN BARANG JADI (AWAL - AKHIR)", "HPP Produksi", "Penyesuaian Brg Jadi", "D", "Selisih Barang Jadi awal dikurangi akhir"),
]

BEBAN_LAIN_COMMON = [
    ("6601", "BEBAN GAJI KARYAWAN OPERASIONAL", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6602", "BEBAN UANG MAKAN OPERASIONAL", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6603", "BEBAN LEMBUR OPERASIONAL", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6604", "BEBAN PENGOBATAN OPERASIONAL", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6611", "BEBAN BENSIN / BBM", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6612", "BEBAN PARKIR / TOL / PORTAL", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6613", "BEBAN OPERASIONAL LAIN-LAIN", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6621", "BEBAN EKSPEDISI / ONGKOS KIRIM", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6631", "BEBAN PENGEPAKAN", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6632", "BEBAN BONGKAR MUAT", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6641", "BEBAN PROMOSI", "Beban Operasional", "Beban Operasional", "D", ""),
    ("6642", "BEBAN IKLAN", "Beban Operasional", "Beban Operasional", "D", ""),
    ("7701", "BEBAN GAJI STAFF KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7702", "BEBAN UANG MAKAN STAFF", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7703", "BEBAN LEMBUR STAFF", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7704", "BEBAN PENGOBATAN STAFF", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7705", "BEBAN TUNJANGAN / THR STAFF", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7711", "BIAYA BENSIN / SOLAR KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7712", "BIAYA TOL / PARKIR KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7713", "BEBAN PERJALANAN DINAS", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7721", "BEBAN ALAT TULIS KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7722", "BEBAN FOTO COPY & CETAK", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7723", "BEBAN PELATIHAN & KONSULTAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7729", "BEBAN KANTOR LAIN-LAIN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7731", "BEBAN LISTRIK", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7732", "BEBAN TELEPON", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7733", "BEBAN INTERNET", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7734", "BEBAN AIR (PDAM)", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7740", "BEBAN RUMAH TANGGA KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7741", "BEBAN DIREKSI", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7742", "BEBAN JASA PEMBUKUAN & PAJAK", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7751", "BEBAN IURAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7752", "BEBAN SUMBANGAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7753", "BEBAN ENTERTAINMENT", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7761", "BEBAN ADMINISTRASI BANK", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7771", "BEBAN PAJAK PP 23 / FINAL", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7772", "BEBAN PAJAK PASAL 21 DITANGGUNG", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7781", "BEBAN PEMELIHARAAN GEDUNG", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7782", "BEBAN PEMELIHARAAN KENDARAAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7783", "BEBAN PEMELIHARAAN INVENTARIS KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7791", "BEBAN PENYUSUTAN BANGUNAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7792", "BEBAN PENYUSUTAN KENDARAAN", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("7793", "BEBAN PENYUSUTAN INVENTARIS KANTOR", "Beban Umum & Admin", "Beban Umum & Admin", "D", ""),
    ("8801", "PENDAPATAN JASA GIRO", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "K", ""),
    ("8802", "BEBAN BUNGA PIHAK III", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "D", ""),
    ("8803", "BEBAN BUNGA PINJAMAN BANK", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "D", ""),
    ("8804", "PEMBULATAN", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "D", ""),
    ("8805", "LABA / (RUGI) SELISIH KURS", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "K", ""),
    ("8806", "PENDAPATAN LAIN-LAIN", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "K", ""),
    ("8809", "PENDAPATAN / (BEBAN) LAIN-LAIN", "Pendapatan/Beban Lain-lain", "P/K Lain-lain", "K", ""),
]


def get_coa_for_modul(modul: str) -> list[tuple[str, str, str, str, str, str]]:
    if modul == "DAGANG":
        return BASE_ASET_KEWAJIBAN_EKUITAS + INVENTORY_DAGANG + ASET_TETAP_COMMON + ASET_TETAP_TAIL + REV_HPP_DAGANG + BEBAN_LAIN_COMMON
    if modul == "JASA":
        return BASE_ASET_KEWAJIBAN_EKUITAS + ASET_TETAP_COMMON + ASET_TETAP_TAIL + REV_HPP_JASA + BEBAN_LAIN_COMMON
    if modul == "MANUFAKTUR":
        return BASE_ASET_KEWAJIBAN_EKUITAS + INVENTORY_MANUFAKTUR + ASET_TETAP_COMMON + ASET_TETAP_MANUFAKTUR_EXTRA + ASET_TETAP_TAIL + REV_HPP_MANUFAKTUR + BEBAN_LAIN_COMMON
    raise ValueError(f"Unknown modul: {modul}")


# ==============================================================================
# HELPERS UMUM
# ==============================================================================
def style_header_row(ws, row: int, headers: list[str], widths: list[int] | None = None):
    for col_idx, text in enumerate(headers, start=1):
        cell = ws.cell(row=row, column=col_idx, value=text)
        cell.font = FONT_HEADER
        cell.fill = FILL_HEADER
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER_DATA
        if widths and col_idx <= len(widths):
            ws.column_dimensions[get_column_letter(col_idx)].width = widths[col_idx - 1]
    ws.row_dimensions[row].height = 24


def setup_sheet(wb, name: str, group: str, hidden: bool = False):
    ws = wb.create_sheet(title=name)
    ws.sheet_properties.tabColor = TAB_COLORS[group]
    ws.views.sheetView[0].showGridLines = True
    if hidden:
        ws.sheet_state = "hidden"
    return ws


BULAN_PROPER = '"Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"'
BULANAN = "ISNUMBER(PROFIL!$B$16)"
TGL_AKHIR = f'DAY(PROFIL!$B$23)&" "&CHOOSE(PROFIL!$B$21,{BULAN_PROPER})&" "&PROFIL!$B$12'
TGL_BULAN_LALU = f'DAY(EOMONTH(PROFIL!$B$23,-1))&" "&CHOOSE(MONTH(EOMONTH(PROFIL!$B$23,-1)),{BULAN_PROPER})&" "&YEAR(EOMONTH(PROFIL!$B$23,-1))'
LBL_BULAN_INI = f'IF({BULANAN},PROFIL!$B$24,"Tahun "&PROFIL!$B$12)'
LBL_SD = f'"1 Januari s.d. "&{TGL_AKHIR}'


def pct(r) -> str:
    """% terhadap penjualan bersih, mengikuti kolom yang tampil (format "Bulan Ini" = kolom bulan ini)."""
    return (f'IF(AND({BULANAN},PROFIL!$B$17="Bulan Ini"),IF(LABA_RUGI!$C$8=0,0,C{r}/LABA_RUGI!$C$8),'
            f'IF(LABA_RUGI!$D$8=0,0,D{r}/LABA_RUGI!$D$8))')


def add_report_header(ws, title: str, jenis: str = "periode"):
    """Judul otomatis: "LAPORAN LABA RUGI - Bulan Maret 2026" + "Untuk periode 1 Januari s.d. 31 Maret 2026"."""
    ws["A1"] = "=PROFIL!B3"
    ws["A1"].font = FONT_TITLE
    if jenis == "tahunan":
        ws["A2"] = f'=PROFIL!$B$26&"{title}"'
        ws["A3"] = '="Untuk tahun yang berakhir 31 Desember "&PROFIL!$B$12'
    else:
        ws["A2"] = f'=PROFIL!$B$26&"{title} - "&{LBL_BULAN_INI}'
        ws["A3"] = f'="Per "&{TGL_AKHIR}' if jenis == "posisi" else f'="Untuk periode "&{LBL_SD}'
    ws["A2"].font = FONT_BOLD
    ws["A3"].font = FONT_SUBTITLE


def set_period_headers(ws, lalu_col: int | None = None):
    """Header kolom C/D (bulan ini/akumulasi) & tahun lalu mengikuti periode di PROFIL."""
    ws["C5"] = f"={LBL_BULAN_INI}"
    ws["D5"] = f"={LBL_SD}"
    if lalu_col:
        ws.cell(row=5, column=lalu_col, value='="Tahun "&(PROFIL!$B$12-1)')


# ==============================================================================
# BUILDERS SHARED
# ==============================================================================
def build_profil(wb, modul: str):
    ws = setup_sheet(wb, "PROFIL", "MASTER")
    style_header_row(ws, 1, ["Parameter", "Nilai", "Keterangan"], [30, 38, 52])
    rows = [
        ("ID_Klien", "", "ID unik klien dari MASTER_ADMIN"),
        ("Nama_Wajib_Pajak", "", "Nama perusahaan / wajib pajak"),
        ("NPWP", "", "15 atau 16 digit angka (simpan sebagai teks)"),
        ("NPPKP", "", "Nomor Pengukuhan PKP (opsional)"),
        ("Alamat", "", "Alamat lengkap perusahaan"),
        ("Kota", "", "Kota domisili"),
        ("No_Telepon", "", "Nomor telepon"),
        ("KLU", "", "Kode Klasifikasi Lapangan Usaha (5 digit)"),
        ("Jenis_Usaha", modul, "DAGANG / JASA / MANUFAKTUR"),
        ("Tanggal_Pengukuhan", "", "Tanggal pengukuhan PKP/usaha (YYYY-MM-DD)"),
        ("Tahun_Buku", 2026, "Tahun buku aktif (4 digit angka, misal 2026)"),
        ("Penandatangan", "", "Nama penandatangan laporan keuangan"),
        ("Jabatan_Penandatangan", "DIREKTUR", "Jabatan penandatangan"),
        ("Kota_Tgl_TTD", "", "Contoh: Sidoarjo, 31 Maret 2027"),
        ("Periode_Laporan", "Tahunan", 'Isi 1..12 untuk bulanan, atau "Tahunan"'),
        ("Format_Laporan", "Dua Kolom", '"Bulan Ini" atau "Dua Kolom" (Bulan Ini + Akumulasi)'),
        ("Tarif_PPh_Badan", 0.11, "Tarif efektif PPh Badan (misal 0.11 untuk fasilitas 50% x 22%)"),
        ("Tgl_Awal_Tahun", "=DATE(B12,1,1)", "Rumus otomatis: 1 Januari tahun buku"),
        ("Tgl_Akhir_Tahun", "=DATE(B12,12,31)", "Rumus otomatis: 31 Desember tahun buku"),
        ("Bulan_Aktif_Angka", "=IF(ISNUMBER(B16),B16,12)", "Rumus bantu: 1..12 (Tahunan = 12)"),
        ("Tgl_Awal_Bulan", "=IF(ISNUMBER(B16),DATE(B12,B16,1),B19)", "Rumus bantu: awal periode terpilih"),
        ("Tgl_Akhir_Bulan", "=EOMONTH(DATE(B12,B21,1),0)", "Rumus bantu: akhir periode terpilih"),
        (
            "Label_Periode",
            '=IF(ISNUMBER(B16),"Bulan "&CHOOSE(B16,"Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember")&" "&B12,"Periode 1 Januari s.d. 31 Desember "&B12)',
            "Judul periode otomatis untuk seluruh laporan",
        ),
        (
            "Label_Akumulasi",
            '=IF(ISNUMBER(B16),"1 Januari s.d. "&DAY(B23)&" "&CHOOSE(B21,"Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember")&" "&B12,"Tahun "&B12)',
            "Label kolom akumulasi s.d. bulan berjalan",
        ),
        (
            "Status_Draft_Label",
            '=IF(OR(INDEX(_CONFIG!$B$2:$B$30,MATCH("STATUS_BLN_"&B21,_CONFIG!$A$2:$A$30,0))="Final",INDEX(_CONFIG!$B$2:$B$30,MATCH("STATUS_BLN_"&B21,_CONFIG!$A$2:$A$30,0))="Locked"),"","[DRAFT] ")',
            'Otomatis menampilkan "[DRAFT] " jika status periode belum Final/Locked',
        ),
    ]
    for idx, (param, val, desc) in enumerate(rows, start=2):
        c1 = ws.cell(row=idx, column=1, value=param)
        c2 = ws.cell(row=idx, column=2, value=val)
        c3 = ws.cell(row=idx, column=3, value=desc)
        c1.font = FONT_BOLD
        c2.font = FONT_BODY
        c3.font = FONT_SUBTITLE
        for c in (c1, c2, c3):
            c.border = BORDER_DATA
        if not (isinstance(val, str) and val.startswith("=")):
            c2.fill = FILL_INPUT
        if param in ("Tgl_Awal_Tahun", "Tgl_Akhir_Tahun", "Tgl_Awal_Bulan", "Tgl_Akhir_Bulan"):
            c2.number_format = FMT_DATE
        elif param == "Tarif_PPh_Badan":
            c2.number_format = FMT_PCT
    isi_profil_tambahan(ws)
    ws.freeze_panes = "A2"


BULAN_UPPER = '"JANUARI","FEBRUARI","MARET","APRIL","MEI","JUNI","JULI","AGUSTUS","SEPTEMBER","OKTOBER","NOVEMBER","DESEMBER"'
# Baris 27+ PROFIL: isian Informasi Profil Wajib Pajak. Baris 2..26 tidak digeser karena dirujuk ribuan rumus.
# Harus sama dengan PROFIL_TAMBAHAN di src/ProvisionKlien.js (dipakai untuk Google Sheet template & klien lama).
PROFIL_TAMBAHAN = [
    ("Kode_Pos", "", "Kode pos (5 digit)"),
    ("Bidang_Usaha", "", "Uraian usaha, misal: Perdagangan eceran bahan pokok"),
    ("Nama_Kuasa", "", "Nama kuasa (opsional)"),
    ("Jabatan_Kuasa", "", "Jabatan kuasa (opsional)"),
    ("Bulan_Tahun_Buku", '="01 - 12"', "Bulan awal - akhir tahun buku (template memakai tahun kalender)"),
    ("Label_Tahun_Buku", '="JANUARI S/D DESEMBER "&B12', "Rumus otomatis"),
    ("Per_Tahun_Ini", "=B20", "Rumus otomatis: 31 Desember tahun buku"),
    ("Per_Tahun_Lalu", "=DATE(B12-1,12,31)", "Rumus otomatis: 31 Desember tahun lalu"),
    ("Tahun_Ini", "=B12", "Rumus otomatis"),
    ("Tahun_Lalu", "=B12-1", "Rumus otomatis"),
    ("Per_Bulan_Ini", f'=DAY(B23)&" "&CHOOSE(B21,{BULAN_UPPER})&" "&B12', "Rumus otomatis: akhir periode laporan"),
    ("Label_Periode_Bulan_Ini", f'="PERIODE JANUARI S/D "&CHOOSE(B21,{BULAN_UPPER})&" "&B12', "Rumus otomatis"),
    ("Per_Bulan_Berjalan_Aktiva", "=EOMONTH(B23,-1)", "Rumus otomatis: akhir bulan sebelum periode laporan (kolom pembanding neraca)"),
    ("Per_Tahun_Lalu_Aktiva", "=DATE(B12-1,12,31)", "Rumus otomatis: 31 Desember tahun lalu"),
]
FMT_TGL_PENDEK = "dd/mm/yy"


def isi_profil_tambahan(ws):
    for idx, (param, val, desc) in enumerate(PROFIL_TAMBAHAN, start=27):
        c1 = ws.cell(row=idx, column=1, value=param)
        c2 = ws.cell(row=idx, column=2, value=val)
        c3 = ws.cell(row=idx, column=3, value=desc)
        c1.font, c2.font, c3.font = FONT_BOLD, FONT_BODY, FONT_SUBTITLE
        for c in (c1, c2, c3):
            c.border = BORDER_DATA
        if not val.startswith("="):
            c2.fill = FILL_INPUT
            c2.number_format = "@"
        elif param in ("Per_Tahun_Ini", "Per_Tahun_Lalu", "Per_Bulan_Berjalan_Aktiva", "Per_Tahun_Lalu_Aktiva"):
            c2.number_format = FMT_TGL_PENDEK


def build_coa(wb, coa_list: list[tuple[str, str, str, str, str, str]]):
    ws = setup_sheet(wb, "COA", "MASTER")
    headers = [
        "Kode_Akun",
        "Nama_Akun",
        "Kategori",
        "Sub_Kelompok",
        "Saldo_Normal",
        "Saldo_Awal",
        "Saldo_Tahun_Lalu",
        "Status",
        "Keterangan",
    ]
    widths = [14, 42, 24, 24, 14, 18, 18, 12, 36]
    style_header_row(ws, 1, headers, widths)
    for idx, (kode, nama, kat, sub, norm, ket) in enumerate(coa_list, start=2):
        vals = [kode, nama, kat, sub, norm, 0, 0, "Aktif", ket]
        for col_i, val in enumerate(vals, start=1):
            c = ws.cell(row=idx, column=col_i, value=val)
            c.font = FONT_BODY
            c.border = BORDER_DATA
            if col_i in (1, 5, 8):
                c.alignment = Alignment(horizontal="center")
            if col_i in (6, 7):
                c.number_format = FMT_NUM
                c.fill = FILL_INPUT
    ws.freeze_panes = "A2"


def build_journal_sheet(wb, name: str):
    ws = setup_sheet(wb, name, "INPUT")
    headers = [
        "ID_Tx",
        "Tanggal",
        "No_Bukti",
        "Kode_Akun",
        "Nama_Akun",
        "Uraian",
        "Debet",
        "Kredit",
        "Status",
        "Sumber",
        "Link_Bukti",
        "Tag_Catatan",
        "Pihak",
    ]
    widths = [18, 13, 18, 13, 36, 38, 18, 18, 11, 14, 28, 22, 26]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, INPUT_MAX_ROW + 1):
        ws.cell(row=r, column=2).number_format = FMT_DATE
        ws.cell(
            row=r,
            column=5,
            value=f'=IF(D{r}="","",IFERROR(INDEX(COA!$B$2:$B${COA_MAX_ROW},MATCH(D{r},COA!$A$2:$A${COA_MAX_ROW},0)),"AKUN TIDAK DITEMUKAN"))',
        )
        ws.cell(row=r, column=7).number_format = FMT_NUM
        ws.cell(row=r, column=8).number_format = FMT_NUM
    ws.freeze_panes = "A2"


def build_kk_nrc(wb, coa_count: int):
    ws = setup_sheet(wb, "KK_NRC", "PROSES")
    month_names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sep", "Okt", "Nov", "Des"]
    headers = ["Kode_Akun", "Nama_Akun", "Kategori", "Normal", "Saldo_Awal"]
    widths = [12, 38, 22, 8, 16]
    for m in month_names:
        headers.extend([f"{m}_Debet", f"{m}_Kredit", f"{m}_Saldo"])
        widths.extend([15, 15, 16])
    headers.extend([
        "Periode_Debet",
        "Periode_Kredit",
        "Akum_Debet",
        "Akum_Kredit",
        "Saldo_Akhir_Periode",
        "Saldo_Awal_Bulan",
        "Kontrol_Selisih",
    ])
    widths.extend([16, 16, 16, 16, 18, 18, 14])
    style_header_row(ws, 1, headers, widths)

    last_coa_row = COA_MAX_ROW
    total_row = last_coa_row + 1

    def sumifs_3_journals(kode_ref: str, col_amt: str, start_dt: str, end_dt: str) -> str:
        parts = []
        for sname in ("KAS", "BANK", "JM"):
            parts.append(
                f'SUMIFS({sname}!${col_amt}$2:${col_amt}${INPUT_MAX_ROW},{sname}!$D$2:$D${INPUT_MAX_ROW},{kode_ref},{sname}!$B$2:$B${INPUT_MAX_ROW},">="&{start_dt},{sname}!$B$2:$B${INPUT_MAX_ROW},"<="&{end_dt},{sname}!$I$2:$I${INPUT_MAX_ROW},"Aktif")'
            )
        return "+".join(parts)

    for r in range(2, last_coa_row + 1):
        ws.cell(row=r, column=1, value=f'=IF(COA!A{r}="","",COA!A{r})')
        ws.cell(row=r, column=2, value=f'=IF(A{r}="","",COA!B{r})')
        ws.cell(row=r, column=3, value=f'=IF(A{r}="","",COA!C{r})')
        ws.cell(row=r, column=4, value=f'=IF(A{r}="","",COA!E{r})')
        ws.cell(row=r, column=5, value=f'=IF(A{r}="","",IF(D{r}="D",COA!F{r},-COA!F{r}))').number_format = FMT_NUM

        for m in range(1, 13):
            c_deb = 5 + (m - 1) * 3 + 1
            c_kre = c_deb + 1
            c_sal = c_deb + 2
            l_deb = get_column_letter(c_deb)
            l_kre = get_column_letter(c_kre)
            prev_sal_col = "E" if m == 1 else get_column_letter(c_deb - 1)
            dt1 = f"DATE(PROFIL!$B$12,{m},1)"
            dt2 = f"EOMONTH(DATE(PROFIL!$B$12,{m},1),0)"

            ws.cell(row=r, column=c_deb, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "G", dt1, dt2)},2))').number_format = FMT_NUM
            ws.cell(row=r, column=c_kre, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "H", dt1, dt2)},2))').number_format = FMT_NUM
            ws.cell(row=r, column=c_sal, value=f'=IF(A{r}="","",ROUND({prev_sal_col}{r}+{l_deb}{r}-{l_kre}{r},2))').number_format = FMT_NUM

        ws.cell(row=r, column=42, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "G", "PROFIL!$B$22", "PROFIL!$B$23")},2))').number_format = FMT_NUM
        ws.cell(row=r, column=43, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "H", "PROFIL!$B$22", "PROFIL!$B$23")},2))').number_format = FMT_NUM
        ws.cell(row=r, column=44, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "G", "PROFIL!$B$19", "PROFIL!$B$23")},2))').number_format = FMT_NUM
        ws.cell(row=r, column=45, value=f'=IF(A{r}="","",ROUND({sumifs_3_journals(f"A{r}", "H", "PROFIL!$B$19", "PROFIL!$B$23")},2))').number_format = FMT_NUM
        ws.cell(row=r, column=46, value=f'=IF(A{r}="","",ROUND(E{r}+AR{r}-AS{r},2))').number_format = FMT_NUM
        ws.cell(row=r, column=47, value=f'=IF(A{r}="","",ROUND(AT{r}-AP{r}+AQ{r},2))').number_format = FMT_NUM
        deb_cols = "+".join(f"{get_column_letter(5 + (m - 1) * 3 + 1)}{r}" for m in range(1, 13))
        kre_cols = "+".join(f"{get_column_letter(5 + (m - 1) * 3 + 2)}{r}" for m in range(1, 13))
        ws.cell(row=r, column=48, value=f'=IF(A{r}="","",ROUND(AO{r}-(E{r}+({deb_cols})-({kre_cols})),2))').number_format = FMT_DEC

        if r <= coa_count + 1:
            for c_i in range(1, 49):
                ws.cell(row=r, column=c_i).font = FONT_BODY
                ws.cell(row=r, column=c_i).border = BORDER_DATA

    ws.cell(row=total_row, column=1, value="TOTAL").font = FONT_BOLD
    ws.cell(row=total_row, column=2, value="Keseimbangan Saldo (Harus 0 / D=K)").font = FONT_BOLD
    for c_i in range(5, 49):
        col_l = get_column_letter(c_i)
        cell = ws.cell(row=total_row, column=c_i, value=f"=ROUND(SUM({col_l}2:{col_l}{last_coa_row}),2)")
        cell.font = FONT_BOLD
        cell.fill = FILL_TOTAL
        cell.border = BORDER_TOTAL
        cell.number_format = FMT_NUM
    ws.freeze_panes = "F2"
    return total_row


def build_aset_tetap(wb):
    ws = setup_sheet(wb, "ASET_TETAP", "PROSES")
    headers = [
        "No",
        "Kelompok_Aset",
        "Kode_Aset",
        "Kode_Akum",
        "Kode_Beban",
        "Nama_Aset",
        "Tgl_Perolehan",
        "Tarif_Tahunan",
        "Harga_Perolehan",
        "Akum_Peny_Awal",
        "Nilai_Buku_Awal",
        "Peny_Per_Bulan",
        "Peny_Bulan_Ini",
        "Peny_Sd_Periode",
        "Akum_Peny_Akhir",
        "Nilai_Buku_Akhir",
        "Sisa_Masa_Bln",
    ]
    widths = [6, 18, 11, 11, 11, 28, 13, 13, 18, 18, 18, 16, 16, 18, 18, 18, 13]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, ASET_MAX_ROW + 1):
        ws.cell(row=r, column=7).number_format = FMT_DATE
        ws.cell(row=r, column=8).number_format = FMT_PCT
        ws.cell(row=r, column=9).number_format = FMT_NUM
        ws.cell(row=r, column=10).number_format = FMT_NUM
        ws.cell(row=r, column=11, value=f'=IF(OR(F{r}="",G{r}=""),"",I{r}-J{r})').number_format = FMT_NUM
        ws.cell(row=r, column=12, value=f'=IF(OR(F{r}="",G{r}=""),"",ROUND(I{r}*H{r}/12,0))').number_format = FMT_NUM
        bln_sd_ini = f'MAX(0,PROFIL!$B$21-IF(YEAR(G{r})=PROFIL!$B$12,MONTH(G{r}),1)+1)'
        bln_sd_lalu = f'MAX(0,(PROFIL!$B$21-1)-IF(YEAR(G{r})=PROFIL!$B$12,MONTH(G{r}),1)+1)'
        peny_sd_ini = f'IF(YEAR(G{r})>PROFIL!$B$12,0,MIN(K{r},L{r}*{bln_sd_ini}))'
        peny_sd_lalu = f'IF(YEAR(G{r})>PROFIL!$B$12,0,MIN(K{r},L{r}*{bln_sd_lalu}))'
        ws.cell(
            row=r,
            column=13,
            value=f'=IF(OR(F{r}="",G{r}=""),"",IF(ISNUMBER(PROFIL!$B$16),({peny_sd_ini})-({peny_sd_lalu}),{peny_sd_ini}))',
        ).number_format = FMT_NUM
        ws.cell(row=r, column=14, value=f'=IF(OR(F{r}="",G{r}=""),"",{peny_sd_ini})').number_format = FMT_NUM
        ws.cell(row=r, column=15, value=f'=IF(OR(F{r}="",G{r}=""),"",J{r}+N{r})').number_format = FMT_NUM
        ws.cell(row=r, column=16, value=f'=IF(OR(F{r}="",G{r}=""),"",I{r}-O{r})').number_format = FMT_NUM
        ws.cell(row=r, column=17, value=f'=IF(OR(F{r}="",G{r}=""),"",IF(L{r}<=0,0,ROUND(P{r}/L{r},1)))').number_format = FMT_DEC

    tot_r = ASET_MAX_ROW + 1
    ws.cell(row=tot_r, column=6, value="TOTAL ASET TETAP").font = FONT_BOLD
    for c_i in (9, 10, 11, 12, 13, 14, 15, 16):
        col_l = get_column_letter(c_i)
        cell = ws.cell(row=tot_r, column=c_i, value=f"=SUM({col_l}2:{col_l}{ASET_MAX_ROW})")
        cell.font = FONT_BOLD
        cell.fill = FILL_TOTAL
        cell.border = BORDER_TOTAL
        cell.number_format = FMT_NUM
    ws.freeze_panes = "A2"
    return tot_r


def build_penyesuaian(wb):
    # Jadwal amortisasi beban dibayar di muka & akrual rutin; dibaca tombol "Buat jurnal penyesuaian" (src/Proses.js).
    ws = setup_sheet(wb, "PENYESUAIAN", "PROSES")
    style_header_row(ws, 1, ["Jenis", "Uraian", "Akun_Debet", "Akun_Kredit", "Bulan_Mulai", "Jumlah_Bulan", "Nilai_Total", "Status"],
                     [14, 34, 12, 12, 13, 13, 18, 11])
    for r in range(2, ASET_MAX_ROW + 1):
        ws.cell(row=r, column=5).number_format = FMT_DATE
        ws.cell(row=r, column=7).number_format = FMT_NUM
    ws.freeze_panes = "A2"


def build_beban(wb, coa_list: list):
    ws = setup_sheet(wb, "BEBAN", "LAPORAN")
    add_report_header(ws, "RINCIAN BEBAN USAHA")
    style_header_row(ws, 5, ["Kode_Akun", "Nama_Akun", "Bulan_Ini", "Akumulasi", "%_Penjualan", "Tahun_Lalu"], [13, 40, 18, 18, 14, 18])
    set_period_headers(ws, 6)

    ops_accounts = [c for c in coa_list if c[2] == "Beban Operasional"]
    adm_accounts = [c for c in coa_list if c[2] == "Beban Umum & Admin"]

    r = 6
    ws.cell(row=r, column=2, value="BEBAN OPERASIONAL").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    ops_start = r
    for kode, *_ in ops_accounts:
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=f'=IFERROR(INDEX(COA!$B$2:$B${COA_MAX_ROW},MATCH(A{r},COA!$A$2:$A${COA_MAX_ROW},0)),"")')
        ws.cell(row=r, column=3, value=f'=SUMIFS(KK_NRC!$AP$2:$AP${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})-SUMIFS(KK_NRC!$AQ$2:$AQ${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f'=SUMIFS(KK_NRC!$AR$2:$AR${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})-SUMIFS(KK_NRC!$AS$2:$AS${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        ws.cell(row=r, column=5, value=f'={pct(r)}').number_format = FMT_PCT
        ws.cell(row=r, column=6, value=f'=SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        for c_i in range(1, 7):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    ops_end = r - 1
    ops_total_row = r
    ws.cell(row=r, column=2, value="TOTAL BEBAN OPERASIONAL")
    ws.cell(row=r, column=3, value=f"=SUM(C{ops_start}:C{ops_end})").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=SUM(D{ops_start}:D{ops_end})").number_format = FMT_NUM
    ws.cell(row=r, column=5, value=f"={pct(r)}").number_format = FMT_PCT
    ws.cell(row=r, column=6, value=f"=SUM(F{ops_start}:F{ops_end})").number_format = FMT_NUM
    for c_i in range(1, 7):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    r += 2

    ws.cell(row=r, column=2, value="BEBAN UMUM & ADMINISTRASI").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    adm_start = r
    for kode, *_ in adm_accounts:
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=f'=IFERROR(INDEX(COA!$B$2:$B${COA_MAX_ROW},MATCH(A{r},COA!$A$2:$A${COA_MAX_ROW},0)),"")')
        ws.cell(row=r, column=3, value=f'=SUMIFS(KK_NRC!$AP$2:$AP${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})-SUMIFS(KK_NRC!$AQ$2:$AQ${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f'=SUMIFS(KK_NRC!$AR$2:$AR${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})-SUMIFS(KK_NRC!$AS$2:$AS${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        ws.cell(row=r, column=5, value=f'={pct(r)}').number_format = FMT_PCT
        ws.cell(row=r, column=6, value=f'=SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},A{r})').number_format = FMT_NUM
        for c_i in range(1, 7):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    adm_end = r - 1
    adm_total_row = r
    ws.cell(row=r, column=2, value="TOTAL BEBAN UMUM & ADMINISTRASI")
    ws.cell(row=r, column=3, value=f"=SUM(C{adm_start}:C{adm_end})").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=SUM(D{adm_start}:D{adm_end})").number_format = FMT_NUM
    ws.cell(row=r, column=5, value=f"={pct(r)}").number_format = FMT_PCT
    ws.cell(row=r, column=6, value=f"=SUM(F{adm_start}:F{adm_end})").number_format = FMT_NUM
    for c_i in range(1, 7):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    r += 2

    grand_row = r
    ws.cell(row=r, column=2, value="TOTAL BEBAN USAHA")
    ws.cell(row=r, column=3, value=f"=C{ops_total_row}+C{adm_total_row}").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=D{ops_total_row}+D{adm_total_row}").number_format = FMT_NUM
    ws.cell(row=r, column=5, value=f"={pct(r)}").number_format = FMT_PCT
    ws.cell(row=r, column=6, value=f"=F{ops_total_row}+F{adm_total_row}").number_format = FMT_NUM
    for c_i in range(1, 7):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL

    return {"ops_total": ops_total_row, "adm_total": adm_total_row, "grand_total": grand_row}


def build_ekuitas(wb, lr_rows: dict):
    ws = setup_sheet(wb, "EKUITAS", "LAPORAN")
    add_report_header(ws, "LAPORAN PERUBAHAN EKUITAS")
    style_header_row(ws, 5, ["Kode_Akun", "Uraian", "Bulan_Ini", "Akumulasi", "Tahun_Lalu"], [13, 40, 18, 18, 18])
    set_period_headers(ws, 5)

    def mutasi_kredit(kode: str, col_d: str, col_k: str) -> str:
        return f'SUMIFS(KK_NRC!${col_k}$2:${col_k}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")-SUMIFS(KK_NRC!${col_d}$2:${col_d}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def saldo_awal_k(kode: str) -> str:
        return f'-SUMIFS(KK_NRC!$E$2:$E${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def saldo_awal_bln(kode: str) -> str:
        return f'-SUMIFS(KK_NRC!$AU$2:$AU${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def lalu(kode: str) -> str:
        return f'SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},"{kode}")'

    rows_spec = [
        # Kolom bulan ini: ekuitas awal bulan = saldo akun ekuitas awal bulan (KK_NRC AU) + laba Januari s.d. bulan lalu.
        ("4401/4410", "Ekuitas Awal Periode (Modal + Saldo Laba Awal)",
         f"={saldo_awal_bln('4401')}+{saldo_awal_bln('4402')}+{saldo_awal_bln('4410')}+{saldo_awal_bln('4420')}+LABA_RUGI!D{lr_rows['laba_bersih']}-LABA_RUGI!C{lr_rows['laba_bersih']}",
         f"={saldo_awal_k('4401')}+{saldo_awal_k('4402')}+{saldo_awal_k('4410')}+{saldo_awal_k('4420')}", f"={lalu('4401')}+{lalu('4402')}+{lalu('4410')}", True),
        ("4401", "Penambahan / (Pengurangan) Modal Disetor", f"={mutasi_kredit('4401','AP','AQ')}", f"={mutasi_kredit('4401','AR','AS')}", 0, False),
        ("4402", "Tambahan Modal Disetor Periode Berjalan", f"={mutasi_kredit('4402','AP','AQ')}", f"={mutasi_kredit('4402','AR','AS')}", 0, False),
        ("4410", "Penyesuaian Saldo Laba", f"={mutasi_kredit('4410','AP','AQ')}", f"={mutasi_kredit('4410','AR','AS')}", 0, False),
        ("", "Laba / (Rugi) Bersih Periode Berjalan", f"=LABA_RUGI!C{lr_rows['laba_bersih']}", f"=LABA_RUGI!D{lr_rows['laba_bersih']}", f"=LABA_RUGI!F{lr_rows['laba_bersih']}", False),
        ("4420", "Prive / Dividen (Pengurang)", f"={mutasi_kredit('4420','AP','AQ')}", f"={mutasi_kredit('4420','AR','AS')}", f"=-({lalu('4420')})", False),
        ("", "SALDO AKHIR EKUITAS", "=SUM(C6:C11)", "=SUM(D6:D11)", "=E6+E10+E11", True),
    ]
    for idx, (kode, uraian, f_bln, f_akum, f_lalu, is_bold) in enumerate(rows_spec, start=6):
        ws.cell(row=idx, column=1, value=kode)
        ws.cell(row=idx, column=2, value=uraian)
        ws.cell(row=idx, column=3, value=f_bln).number_format = FMT_NUM
        ws.cell(row=idx, column=4, value=f_akum).number_format = FMT_NUM
        ws.cell(row=idx, column=5, value=f_lalu).number_format = FMT_NUM
        for c_i in range(1, 6):
            cell = ws.cell(row=idx, column=c_i)
            cell.font = FONT_BOLD if is_bold else FONT_BODY
            cell.border = BORDER_TOTAL if idx == 12 else BORDER_DATA
            if is_bold:
                cell.fill = FILL_TOTAL
    return {"laba_row": 10, "akhir_row": 12}


def build_mutasi_kas(wb):
    ws = setup_sheet(wb, "MUTASI_KAS", "LAPORAN")
    add_report_header(ws, "LAPORAN MUTASI KAS & BANK")
    style_header_row(ws, 5, ["Kode_Akun", "Uraian", "Bulan_Ini", "Akumulasi"], [13, 40, 18, 18])
    set_period_headers(ws)

    def val_kk(kode: str, col: str) -> str:
        return f'SUMIFS(KK_NRC!${col}$2:${col}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def val_kk_lain(col: str) -> str:
        total_kasbank = f'SUMIFS(KK_NRC!${col}$2:${col}${COA_MAX_ROW},COA!$D$2:$D${COA_MAX_ROW},"Kas & Setara Kas")'
        return f'{total_kasbank}-({val_kk("1101", col)})-({val_kk("1111", col)})-({val_kk("1112", col)})'

    kas_bank_rows = [
        ("1101", "Kas", lambda col: val_kk("1101", col)),
        ("1111", "Bank Utama (IDR)", lambda col: val_kk("1111", col)),
        ("1112", "Bank Kedua (IDR/Valas)", lambda col: val_kk("1112", col)),
        ("1102/1113+", "Kas & Bank Tambahan Lainnya", lambda col: val_kk_lain(col)),
    ]

    r = 6
    ws.cell(row=r, column=2, value="SALDO AWAL KAS & BANK").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    awal_start = r
    for kode, nama, fn in kas_bank_rows:
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=nama)
        ws.cell(row=r, column=3, value=f"={fn('AU')}").number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f"={fn('E')}").number_format = FMT_NUM
        for c_i in range(1, 5):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    awal_end = r - 1
    awal_tot = r
    ws.cell(row=r, column=2, value="TOTAL SALDO AWAL")
    ws.cell(row=r, column=3, value=f"=SUM(C{awal_start}:C{awal_end})").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=SUM(D{awal_start}:D{awal_end})").number_format = FMT_NUM
    for c_i in range(1, 5):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    r += 2

    ws.cell(row=r, column=2, value="PENERIMAAN KAS & BANK").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    in_start = r
    for kode, nama, fn in kas_bank_rows:
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=f"Penerimaan {nama}")
        ws.cell(row=r, column=3, value=f"={fn('AP')}").number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f"={fn('AR')}").number_format = FMT_NUM
        for c_i in range(1, 5):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    in_end = r - 1
    in_tot = r
    ws.cell(row=r, column=2, value="TOTAL PENERIMAAN")
    ws.cell(row=r, column=3, value=f"=SUM(C{in_start}:C{in_end})").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=SUM(D{in_start}:D{in_end})").number_format = FMT_NUM
    for c_i in range(1, 5):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    r += 2

    ws.cell(row=r, column=2, value="PENGELUARAN KAS & BANK").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    out_start = r
    for kode, nama, fn in kas_bank_rows:
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=f"Pengeluaran {nama}")
        ws.cell(row=r, column=3, value=f"={fn('AQ')}").number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f"={fn('AS')}").number_format = FMT_NUM
        for c_i in range(1, 5):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    out_end = r - 1
    out_tot = r
    ws.cell(row=r, column=2, value="TOTAL PENGELUARAN")
    ws.cell(row=r, column=3, value=f"=SUM(C{out_start}:C{out_end})").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=SUM(D{out_start}:D{out_end})").number_format = FMT_NUM
    for c_i in range(1, 5):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    r += 2

    ws.cell(row=r, column=2, value="SALDO AKHIR KAS & BANK (Per Akun)").font = FONT_SECTION
    ws.cell(row=r, column=2).fill = FILL_SECTION
    r += 1
    for i, (kode, nama, _fn) in enumerate(kas_bank_rows):
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=nama)
        ws.cell(row=r, column=3, value=f"=C{awal_start+i}+C{in_start+i}-C{out_start+i}").number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f"=D{awal_start+i}+D{in_start+i}-D{out_start+i}").number_format = FMT_NUM
        for c_i in range(1, 5):
            ws.cell(row=r, column=c_i).font = FONT_BODY
            ws.cell(row=r, column=c_i).border = BORDER_DATA
        r += 1
    end_tot = r
    ws.cell(row=r, column=2, value="TOTAL SALDO AKHIR KAS & BANK")
    ws.cell(row=r, column=3, value=f"=C{awal_tot}+C{in_tot}-C{out_tot}").number_format = FMT_NUM
    ws.cell(row=r, column=4, value=f"=D{awal_tot}+D{in_tot}-D{out_tot}").number_format = FMT_NUM
    for c_i in range(1, 5):
        ws.cell(row=r, column=c_i).font = FONT_BOLD
        ws.cell(row=r, column=c_i).fill = FILL_TOTAL
        ws.cell(row=r, column=c_i).border = BORDER_TOTAL
    return {"saldo_akhir": end_tot}


def build_rekon_fiskal(wb, lr_rows: dict):
    ws = setup_sheet(wb, "REKON_FISKAL", "LAPORAN")
    add_report_header(ws, "REKONSILIASI LABA KOMERSIAL & FISKAL + ANGSURAN PPH 25")
    style_header_row(ws, 5, ["Kode", "Uraian", "Jumlah", "Keterangan"], [12, 46, 20, 36])

    def saldo_d(kode: str) -> str:
        return f'SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    spec = [
        ("", "Laba Komersial Sebelum Pajak", f"=LABA_RUGI!D{lr_rows['lbt']}", "Dari Laporan Laba Rugi", True, False),
        ("", "KOREKSI FISKAL POSITIF (Menambah Laba Fiskal)", None, "", False, True),
        ("7741", "Biaya Direksi / Natura", f"={saldo_d('7741')}", "Otomatis dari akun 7741 (atau sesuaikan)", False, False),
        ("7752", "Beban Sumbangan", f"={saldo_d('7752')}", "Otomatis dari akun 7752", False, False),
        ("7753", "Beban Entertainment (Tanpa Daftar Nominatif)", 0, "Isi manual jika ada koreksi fiskal", False, False),
        ("", "Koreksi Fiskal Positif Lainnya (Selisih Penyusutan, dll.)", 0, "Isi manual atau dari jurnal koreksi", False, False),
        ("", "Jumlah Koreksi Fiskal Positif", "=SUM(C8:C11)", "", True, False),
        ("", "KOREKSI FISKAL NEGATIF (Mengurangi Laba Fiskal)", None, "", False, True),
        ("8801", "Penghasilan Jasa Giro / Bunga Final", f"=-({saldo_d('8801')})", "PPh Final Ps 4(2)", False, False),
        ("", "Koreksi Fiskal Negatif Lainnya", 0, "Isi manual jika ada", False, False),
        ("", "Jumlah Koreksi Fiskal Negatif", "=SUM(C14:C15)", "", True, False),
        ("", "Laba Kena Pajak (Fiskal)", "=C6+C12-C16", "", True, False),
        ("", "Laba Kena Pajak Pembulatan (Ribuan Ke Bawah)", "=ROUNDDOWN(MAX(0,C17),-3)", "", True, False),
        ("", "PPh Badan Terutang (Sesuai Tarif di PROFIL)", "=ROUND(C18*PROFIL!B18,0)", "Tarif efektif di PROFIL!B18", True, False),
        ("", "KREDIT PAJAK TAHUN BERJALAN", None, "", False, True),
        ("1147", "Kredit Pajak PPh Pasal 22", f"={saldo_d('1147')}", "Dari saldo 1147", False, False),
        ("1149", "Kredit Pajak PPh Pasal 23", f"={saldo_d('1149')}", "Dari saldo 1149", False, False),
        ("1150", "Kredit Pajak PPh Pasal 25", f"={saldo_d('1150')}", "Dari saldo 1150", False, False),
        ("", "Jumlah Kredit Pajak", "=SUM(C21:C23)", "", True, False),
        ("", "Kurang / (Lebih) Bayar PPh Pasal 29", "=C19-C24", "Dicatat ke akun 3392 saat tutup buku", True, False),
        ("", "PERHITUNGAN ANGSURAN PPH PASAL 25 TAHUN BERIKUTNYA", None, "", False, True),
        ("", "Dasar PPh Terutang (Dikurangi Kredit PPh 22/23)", "=MAX(0,C19-C21-C22)", "", False, False),
        ("", "Angsuran PPh Pasal 25 per Bulan (Dibagi 12)", "=ROUND(C27/12,0)", "Untuk masa pajak tahun berikutnya", True, False),
    ]
    for idx, (kode, uraian, f_val, ket, is_bold, is_sec) in enumerate(spec, start=6):
        ws.cell(row=idx, column=1, value=kode)
        ws.cell(row=idx, column=2, value=uraian)
        ws.cell(row=idx, column=4, value=ket)
        if is_sec:
            for c_i in range(1, 5):
                ws.cell(row=idx, column=c_i).font = FONT_SECTION
                ws.cell(row=idx, column=c_i).fill = FILL_SECTION
        else:
            c3 = ws.cell(row=idx, column=3, value=f_val)
            c3.number_format = FMT_NUM
            if isinstance(f_val, (int, float)):
                c3.fill = FILL_INPUT
            for c_i in range(1, 5):
                cell = ws.cell(row=idx, column=c_i)
                cell.font = FONT_BOLD if is_bold else FONT_BODY
                cell.border = BORDER_TOTAL if idx in (19, 25, 28) else BORDER_DATA
                if is_bold:
                    cell.fill = FILL_TOTAL


def build_system_sheets(wb, modul: str, metode_stok: str):
    cfg = setup_sheet(wb, "_CONFIG", "SISTEM", hidden=True)
    style_header_row(cfg, 1, ["Kunci", "Nilai", "Keterangan"], [24, 34, 46])
    cfg_rows = [
        ("NAMA_TEMPLATE", f"Modul {modul.title()} - webapp-LK", f"Template bersih varian {modul}"),
        ("VERSI_TEMPLATE", "2.0", "Versi struktur bersih tanpa merge cells"),
        ("MODUL", modul, "DAGANG / JASA / MANUFAKTUR"),
        ("METODE_STOK", metode_stok, "RATA_RATA / FIFO / TIDAK_ADA"),
        ("TAHUN_PAJAK_AKTIF", "=PROFIL!B12", "Mengikuti PROFIL!B12"),
    ]
    for m in range(1, 13):
        cfg_rows.append((f"STATUS_BLN_{m}", "Draft", f"Status periode bulan {m}: Draft/Preview/Final/Locked"))
    for idx, (k, v, d) in enumerate(cfg_rows, start=2):
        cfg.cell(row=idx, column=1, value=k).font = FONT_BOLD
        cfg.cell(row=idx, column=2, value=v).font = FONT_BODY
        cfg.cell(row=idx, column=3, value=d).font = FONT_SUBTITLE

    log = setup_sheet(wb, "_LOG", "SISTEM", hidden=True)
    style_header_row(log, 1, ["Waktu", "Email", "Aksi", "Tab", "Baris", "Nilai_Lama", "Nilai_Baru", "Alasan"], [20, 28, 16, 16, 10, 24, 24, 34])


# ==============================================================================
# BUILDERS KHUSUS PER MODUL (MASTER ITEM, REGISTER, STOK, PROYEK, HPP, LR, NRC, CALK, CEK)
# ==============================================================================
def build_master_item(wb, include_jenis_item: bool):
    name = "MASTER_ITEM" if include_jenis_item else "MASTER_BARANG"
    ws = setup_sheet(wb, name, "MASTER")
    if include_jenis_item:
        headers = ["Kode_Barang", "Nama_Barang", "Satuan", "Qty_Awal", "Harga_Awal", "Nilai_Awal", "Harga_Jual_Standar", "Status", "Jenis_Item"]
        widths = [16, 36, 12, 14, 16, 18, 18, 12, 16]
    else:
        headers = ["Kode_Barang", "Nama_Barang", "Satuan", "Qty_Awal", "Harga_Awal", "Nilai_Awal", "Harga_Jual_Standar", "Status"]
        widths = [16, 36, 12, 14, 16, 18, 18, 12]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, BARANG_MAX_ROW + 1):
        ws.cell(row=r, column=6, value=f'=IF(A{r}="","",ROUND(D{r}*E{r},0))').number_format = FMT_NUM
        ws.cell(row=r, column=4).number_format = FMT_DEC
        ws.cell(row=r, column=5).number_format = FMT_NUM
        ws.cell(row=r, column=7).number_format = FMT_NUM
    ws.freeze_panes = "A2"
    return name


def build_register_beli(wb, item_sheet: str):
    ws = setup_sheet(wb, "REGISTER_BELI", "INPUT")
    headers = [
        "ID_Tx", "Tanggal", "No_Bukti", "Supplier", "Kode_Barang", "Nama_Barang", "Satuan",
        "Qty", "Harga_Satuan", "DPP", "PPN", "PPh_22", "Total", "Cara_Bayar", "Status", "Sumber", "Link_Bukti",
    ]
    widths = [18, 13, 18, 26, 15, 30, 10, 12, 16, 18, 16, 16, 18, 13, 11, 13, 30]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, INPUT_MAX_ROW + 1):
        ws.cell(row=r, column=2).number_format = FMT_DATE
        ws.cell(row=r, column=6, value=f'=IF(E{r}="","",IFERROR(INDEX({item_sheet}!$B$2:$B${BARANG_MAX_ROW},MATCH(E{r},{item_sheet}!$A$2:$A${BARANG_MAX_ROW},0)),"BARANG TIDAK ADA"))')
        ws.cell(row=r, column=7, value=f'=IF(E{r}="","",IFERROR(INDEX({item_sheet}!$C$2:$C${BARANG_MAX_ROW},MATCH(E{r},{item_sheet}!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws.cell(row=r, column=8).number_format = FMT_DEC
        ws.cell(row=r, column=9).number_format = FMT_NUM
        ws.cell(row=r, column=10, value=f'=IF(A{r}="","",ROUND(H{r}*I{r},0))').number_format = FMT_NUM
        ws.cell(row=r, column=11).number_format = FMT_NUM
        ws.cell(row=r, column=12).number_format = FMT_NUM
        ws.cell(row=r, column=13, value=f'=IF(A{r}="","",J{r}+K{r}+L{r})').number_format = FMT_NUM
    ws.freeze_panes = "A2"


def build_register_jual(wb, item_sheet: str):
    ws = setup_sheet(wb, "REGISTER_JUAL", "INPUT")
    headers = [
        "ID_Tx", "Tanggal", "No_Invoice", "No_Faktur", "Customer", "Kode_Barang", "Nama_Barang", "Satuan",
        "Qty", "Harga_Satuan", "DPP", "PPN", "PPh_22", "Total", "No_Bukpot_22", "Tgl_Bukpot", "Cara_Bayar", "Status", "Sumber", "Link_Bukti",
    ]
    widths = [18, 13, 20, 22, 26, 15, 30, 10, 12, 16, 18, 16, 16, 18, 18, 13, 13, 11, 13, 30]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, INPUT_MAX_ROW + 1):
        ws.cell(row=r, column=2).number_format = FMT_DATE
        ws.cell(row=r, column=7, value=f'=IF(F{r}="","",IFERROR(INDEX({item_sheet}!$B$2:$B${BARANG_MAX_ROW},MATCH(F{r},{item_sheet}!$A$2:$A${BARANG_MAX_ROW},0)),"BARANG TIDAK ADA"))')
        ws.cell(row=r, column=8, value=f'=IF(F{r}="","",IFERROR(INDEX({item_sheet}!$C$2:$C${BARANG_MAX_ROW},MATCH(F{r},{item_sheet}!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws.cell(row=r, column=9).number_format = FMT_DEC
        ws.cell(row=r, column=10).number_format = FMT_NUM
        ws.cell(row=r, column=11, value=f'=IF(A{r}="","",ROUND(I{r}*J{r},0))').number_format = FMT_NUM
        ws.cell(row=r, column=12).number_format = FMT_NUM
        ws.cell(row=r, column=13).number_format = FMT_NUM
        ws.cell(row=r, column=14, value=f'=IF(A{r}="","",K{r}+L{r}-M{r})').number_format = FMT_NUM
        ws.cell(row=r, column=16).number_format = FMT_DATE
    ws.freeze_panes = "A2"


def build_mutasi_stok_dagang(wb):
    ws = setup_sheet(wb, "MUTASI_STOK", "PROSES")
    headers = [
        "Bulan", "Kode_Barang", "Nama_Barang", "Satuan", "Qty_Awal", "Nilai_Awal",
        "Qty_Masuk", "Nilai_Masuk", "Qty_Keluar", "HPP_Keluar", "Qty_Akhir", "Nilai_Akhir", "Harga_Rata_Rata", "Status_Proses",
    ]
    widths = [9, 15, 32, 10, 14, 18, 14, 18, 14, 18, 14, 18, 16, 16]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, STOK_MAX_ROW + 1):
        ws.cell(row=r, column=3, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_BARANG!$B$2:$B${BARANG_MAX_ROW},MATCH(B{r},MASTER_BARANG!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws.cell(row=r, column=4, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_BARANG!$C$2:$C${BARANG_MAX_ROW},MATCH(B{r},MASTER_BARANG!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws.cell(row=r, column=7, value=f'=IF(B{r}="","",SUMIFS(REGISTER_BELI!$H$2:$H${INPUT_MAX_ROW},REGISTER_BELI!$E$2:$E${INPUT_MAX_ROW},B{r},REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_BELI!$O$2:$O${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_DEC
        ws.cell(row=r, column=8, value=f'=IF(B{r}="","",SUMIFS(REGISTER_BELI!$J$2:$J${INPUT_MAX_ROW},REGISTER_BELI!$E$2:$E${INPUT_MAX_ROW},B{r},REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_BELI!$O$2:$O${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_NUM
        ws.cell(row=r, column=9, value=f'=IF(B{r}="","",SUMIFS(REGISTER_JUAL!$I$2:$I${INPUT_MAX_ROW},REGISTER_JUAL!$F$2:$F${INPUT_MAX_ROW},B{r},REGISTER_JUAL!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_JUAL!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_JUAL!$R$2:$R${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_DEC
        ws.cell(row=r, column=10, value=f'=IF(B{r}="","",IF(E{r}+G{r}<=0,0,ROUND(I{r}*((F{r}+H{r})/(E{r}+G{r})),0)))').number_format = FMT_NUM
        ws.cell(row=r, column=11, value=f'=IF(B{r}="","",E{r}+G{r}-I{r})').number_format = FMT_DEC
        ws.cell(row=r, column=12, value=f'=IF(B{r}="","",F{r}+H{r}-J{r})').number_format = FMT_NUM
        ws.cell(row=r, column=13, value=f'=IF(B{r}="","",IF(K{r}<=0,0,ROUND(L{r}/K{r},2)))').number_format = FMT_DEC
    ws.freeze_panes = "A2"


def build_daftar_proyek_jasa(wb):
    ws = setup_sheet(wb, "DAFTAR_PROYEK", "INPUT")
    headers = [
        "ID_Proyek", "Nama_Proyek", "Nama_Klien", "Jenis_Jasa", "Tgl_Mulai", "Tgl_Selesai",
        "Nilai_Kontrak", "Pendapatan_Diakui", "Beban_Tenaga_Ahli", "Beban_Bahan_Alat",
        "Beban_Lainnya", "Jumlah_Beban_Langsung", "Laba_Kotor_Proyek", "Margin_%", "Status_Proyek", "Link_Kontrak",
    ]
    widths = [14, 32, 26, 18, 13, 13, 18, 18, 18, 18, 16, 20, 18, 11, 14, 28]
    style_header_row(ws, 1, headers, widths)
    for r in range(2, PROYEK_MAX_ROW + 1):
        ws.cell(row=r, column=5).number_format = FMT_DATE
        ws.cell(row=r, column=6).number_format = FMT_DATE
        for c_i in (7, 8, 9, 10, 11):
            ws.cell(row=r, column=c_i).number_format = FMT_NUM
        ws.cell(row=r, column=12, value=f'=IF(A{r}="","",SUM(I{r}:K{r}))').number_format = FMT_NUM
        ws.cell(row=r, column=13, value=f'=IF(A{r}="","",H{r}-L{r})').number_format = FMT_NUM
        ws.cell(row=r, column=14, value=f'=IF(A{r}="","",IF(H{r}=0,0,M{r}/H{r}))').number_format = FMT_PCT
    tot_r = PROYEK_MAX_ROW + 1
    ws.cell(row=tot_r, column=2, value="TOTAL PROYEK AKTIF (SELESAI / BERJALAN)").font = FONT_BOLD
    for c_i in (7, 8, 9, 10, 11, 12, 13):
        col_l = get_column_letter(c_i)
        cell = ws.cell(row=tot_r, column=c_i, value=f'=SUMIFS({col_l}2:{col_l}{PROYEK_MAX_ROW},O2:O{PROYEK_MAX_ROW},"<>Batal")')
        cell.font = FONT_BOLD
        cell.fill = FILL_TOTAL
        cell.border = BORDER_TOTAL
        cell.number_format = FMT_NUM
    ws.cell(row=tot_r, column=14, value=f"=IF(H{tot_r}=0,0,M{tot_r}/H{tot_r})").number_format = FMT_PCT
    ws.cell(row=tot_r, column=14).font = FONT_BOLD
    ws.cell(row=tot_r, column=14).fill = FILL_TOTAL
    ws.cell(row=tot_r, column=14).border = BORDER_TOTAL
    ws.freeze_panes = "A2"
    return tot_r


def build_manufaktur_proses_sheets(wb):
    # 1. MUTASI_BAHAN_BAKU
    ws_bb = setup_sheet(wb, "MUTASI_BAHAN_BAKU", "PROSES")
    headers_bb = [
        "Bulan", "Kode_Bahan", "Nama_Bahan", "Satuan", "Qty_Awal", "Nilai_Awal",
        "Qty_Beli", "Nilai_Beli", "Qty_Pakai_Produksi", "Nilai_Pakai_Produksi", "Qty_Akhir", "Nilai_Akhir", "Harga_Rata_Rata", "Status_Proses",
    ]
    widths_bb = [9, 15, 32, 10, 14, 18, 14, 18, 16, 18, 14, 18, 16, 16]
    style_header_row(ws_bb, 1, headers_bb, widths_bb)
    for r in range(2, STOK_MAX_ROW + 1):
        ws_bb.cell(row=r, column=3, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_ITEM!$B$2:$B${BARANG_MAX_ROW},MATCH(B{r},MASTER_ITEM!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws_bb.cell(row=r, column=4, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_ITEM!$C$2:$C${BARANG_MAX_ROW},MATCH(B{r},MASTER_ITEM!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws_bb.cell(row=r, column=7, value=f'=IF(B{r}="","",SUMIFS(REGISTER_BELI!$H$2:$H${INPUT_MAX_ROW},REGISTER_BELI!$E$2:$E${INPUT_MAX_ROW},B{r},REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_BELI!$O$2:$O${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_DEC
        ws_bb.cell(row=r, column=8, value=f'=IF(B{r}="","",SUMIFS(REGISTER_BELI!$J$2:$J${INPUT_MAX_ROW},REGISTER_BELI!$E$2:$E${INPUT_MAX_ROW},B{r},REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_BELI!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_BELI!$O$2:$O${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_NUM
        ws_bb.cell(row=r, column=9).number_format = FMT_DEC
        ws_bb.cell(row=r, column=10, value=f'=IF(B{r}="","",IF(E{r}+G{r}<=0,0,ROUND(I{r}*((F{r}+H{r})/(E{r}+G{r})),0)))').number_format = FMT_NUM
        ws_bb.cell(row=r, column=11, value=f'=IF(B{r}="","",E{r}+G{r}-I{r})').number_format = FMT_DEC
        ws_bb.cell(row=r, column=12, value=f'=IF(B{r}="","",F{r}+H{r}-J{r})').number_format = FMT_NUM
        ws_bb.cell(row=r, column=13, value=f'=IF(B{r}="","",IF(K{r}<=0,0,ROUND(L{r}/K{r},2)))').number_format = FMT_DEC
    ws_bb.freeze_panes = "A2"

    # 2. PRODUKSI_WIP
    ws_wip = setup_sheet(wb, "PRODUKSI_WIP", "PROSES")
    headers_wip = [
        "Bulan", "No_Batch", "Kode_Produk", "Nama_Produk", "Qty_Rencana", "Qty_Selesai",
        "Nilai_WIP_Awal", "Pemakaian_Bahan_Baku", "BTKL", "BOP", "Total_Biaya_Produksi",
        "Nilai_WIP_Akhir", "HPP_Produksi_Selesai", "HPP_Per_Unit", "Status_Batch",
    ]
    widths_wip = [9, 16, 15, 30, 14, 14, 18, 20, 16, 16, 20, 18, 20, 16, 14]
    style_header_row(ws_wip, 1, headers_wip, widths_wip)
    for r in range(2, WIP_MAX_ROW + 1):
        ws_wip.cell(row=r, column=4, value=f'=IF(C{r}="","",IFERROR(INDEX(MASTER_ITEM!$B$2:$B${BARANG_MAX_ROW},MATCH(C{r},MASTER_ITEM!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        for c_i in (5, 6):
            ws_wip.cell(row=r, column=c_i).number_format = FMT_DEC
        for c_i in (7, 8, 9, 10, 12):
            ws_wip.cell(row=r, column=c_i).number_format = FMT_NUM
        ws_wip.cell(row=r, column=11, value=f'=IF(B{r}="","",H{r}+I{r}+J{r})').number_format = FMT_NUM
        ws_wip.cell(row=r, column=13, value=f'=IF(B{r}="","",G{r}+K{r}-L{r})').number_format = FMT_NUM
        ws_wip.cell(row=r, column=14, value=f'=IF(B{r}="","",IF(F{r}<=0,0,ROUND(M{r}/F{r},2)))').number_format = FMT_DEC
    ws_wip.freeze_panes = "A2"

    # 3. MUTASI_BARANG_JADI
    ws_fg = setup_sheet(wb, "MUTASI_BARANG_JADI", "PROSES")
    headers_fg = [
        "Bulan", "Kode_Produk", "Nama_Produk", "Satuan", "Qty_Awal", "Nilai_Awal",
        "Qty_Masuk_Produksi", "Nilai_Masuk_Produksi", "Qty_Terjual", "HPP_Terjual", "Qty_Akhir", "Nilai_Akhir", "Harga_Rata_Rata", "Status_Proses",
    ]
    widths_fg = [9, 15, 32, 10, 14, 18, 16, 20, 14, 18, 14, 18, 16, 16]
    style_header_row(ws_fg, 1, headers_fg, widths_fg)
    for r in range(2, STOK_MAX_ROW + 1):
        ws_fg.cell(row=r, column=3, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_ITEM!$B$2:$B${BARANG_MAX_ROW},MATCH(B{r},MASTER_ITEM!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws_fg.cell(row=r, column=4, value=f'=IF(B{r}="","",IFERROR(INDEX(MASTER_ITEM!$C$2:$C${BARANG_MAX_ROW},MATCH(B{r},MASTER_ITEM!$A$2:$A${BARANG_MAX_ROW},0)),""))')
        ws_fg.cell(row=r, column=7, value=f'=IF(B{r}="","",SUMIFS(PRODUKSI_WIP!$F$2:$F${WIP_MAX_ROW},PRODUKSI_WIP!$C$2:$C${WIP_MAX_ROW},B{r},PRODUKSI_WIP!$A$2:$A${WIP_MAX_ROW},A{r},PRODUKSI_WIP!$O$2:$O${WIP_MAX_ROW},"Selesai"))').number_format = FMT_DEC
        ws_fg.cell(row=r, column=8, value=f'=IF(B{r}="","",SUMIFS(PRODUKSI_WIP!$M$2:$M${WIP_MAX_ROW},PRODUKSI_WIP!$C$2:$C${WIP_MAX_ROW},B{r},PRODUKSI_WIP!$A$2:$A${WIP_MAX_ROW},A{r},PRODUKSI_WIP!$O$2:$O${WIP_MAX_ROW},"Selesai"))').number_format = FMT_NUM
        ws_fg.cell(row=r, column=9, value=f'=IF(B{r}="","",SUMIFS(REGISTER_JUAL!$I$2:$I${INPUT_MAX_ROW},REGISTER_JUAL!$F$2:$F${INPUT_MAX_ROW},B{r},REGISTER_JUAL!$B$2:$B${INPUT_MAX_ROW},">="&DATE(PROFIL!$B$12,A{r},1),REGISTER_JUAL!$B$2:$B${INPUT_MAX_ROW},"<="&EOMONTH(DATE(PROFIL!$B$12,A{r},1),0),REGISTER_JUAL!$R$2:$R${INPUT_MAX_ROW},"Aktif"))').number_format = FMT_DEC
        ws_fg.cell(row=r, column=10, value=f'=IF(B{r}="","",IF(E{r}+G{r}<=0,0,ROUND(I{r}*((F{r}+H{r})/(E{r}+G{r})),0)))').number_format = FMT_NUM
        ws_fg.cell(row=r, column=11, value=f'=IF(B{r}="","",E{r}+G{r}-I{r})').number_format = FMT_DEC
        ws_fg.cell(row=r, column=12, value=f'=IF(B{r}="","",F{r}+H{r}-J{r})').number_format = FMT_NUM
        ws_fg.cell(row=r, column=13, value=f'=IF(B{r}="","",IF(K{r}<=0,0,ROUND(L{r}/K{r},2)))').number_format = FMT_DEC
    ws_fg.freeze_panes = "A2"


def build_hpp_dagang(wb):
    ws = setup_sheet(wb, "HPP", "LAPORAN")
    add_report_header(ws, "PERHITUNGAN BEBAN POKOK PENJUALAN")
    style_header_row(ws, 5, ["Kode", "Uraian", "Bulan_Ini", "Akumulasi", "%_Penjualan", "Tahun_Lalu"], [12, 38, 18, 18, 14, 18])
    set_period_headers(ws, 6)
    data = [
        ("1151", "Persediaan Awal Barang Dagangan",
         f'=SUMIFS(KK_NRC!$AU$2:$AU${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")',
         f'=SUMIFS(KK_NRC!$E$2:$E${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")', 0),
        ("", "Pembelian / Penambahan Persediaan",
         f'=SUMIFS(KK_NRC!$AP$2:$AP${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")',
         f'=SUMIFS(KK_NRC!$AR$2:$AR${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")', 0),
        ("", "Barang Tersedia Untuk Dijual", "=C6+C7", "=D6+D7", "=F6+F7"),
        ("1151", "Persediaan Akhir Barang Dagangan",
         f'=SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")',
         f'=SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"1151")',
         f'=SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},"1151")'),
        ("5511", "Total Beban Pokok Penjualan", "=C8-C9", "=D8-D9", "=F8-F9"),
    ]
    for idx, (kode, uraian, f_bln, f_akum, f_lalu) in enumerate(data, start=6):
        is_bold = idx in (8, 10)
        ws.cell(row=idx, column=1, value=kode)
        ws.cell(row=idx, column=2, value=uraian)
        ws.cell(row=idx, column=3, value=f_bln).number_format = FMT_NUM
        ws.cell(row=idx, column=4, value=f_akum).number_format = FMT_NUM
        ws.cell(row=idx, column=5, value=f'={pct(idx)}').number_format = FMT_PCT
        ws.cell(row=idx, column=6, value=f_lalu).number_format = FMT_NUM
        for c_i in range(1, 7):
            cell = ws.cell(row=idx, column=c_i)
            cell.font = FONT_BOLD if is_bold else FONT_BODY
            cell.border = BORDER_TOTAL if idx == 10 else BORDER_DATA
            if idx == 10:
                cell.fill = FILL_TOTAL
    return 10


def build_hpp_produksi(wb):
    ws = setup_sheet(wb, "HPP_PRODUKSI", "LAPORAN")
    add_report_header(ws, "LAPORAN HARGA POKOK PRODUKSI & HARGA POKOK PENJUALAN")
    style_header_row(ws, 5, ["Kode", "Uraian", "Bulan_Ini", "Akumulasi", "%_Penjualan", "Tahun_Lalu"], [12, 46, 18, 18, 14, 18])
    set_period_headers(ws, 6)

    def net_d(kode: str, col_d: str, col_k: str) -> str:
        return f'SUMIFS(KK_NRC!${col_d}$2:${col_d}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")-SUMIFS(KK_NRC!${col_k}$2:${col_k}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def val_kk(kode: str, col: str) -> str:
        return f'SUMIFS(KK_NRC!${col}$2:${col}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def lalu(kode: str) -> str:
        return f'SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},"{kode}")'

    spec = [
        ("", "BAHAN BAKU", None, None, None, "SECTION"),                                                         # 6
        ("1151", "Persediaan Bahan Baku Awal", f"={val_kk('1151','AU')}", f"={val_kk('1151','E')}", 0, "DATA"),   # 7
        ("1151", "Pembelian Bahan Baku", f"={val_kk('1151','AP')}", f"={val_kk('1151','AR')}", 0, "DATA"),        # 8
        ("", "Bahan Baku Tersedia Untuk Dipakai", "=C7+C8", "=D7+D8", "=F7+F8", "SUBTOTAL"),                     # 9
        ("1151", "Persediaan Bahan Baku Akhir", f"={val_kk('1151','AT')}", f"={val_kk('1151','AT')}", f"={lalu('1151')}", "DATA"), # 10
        ("5521", "Pemakaian Bahan Baku (Bahan Baku Terpakai)", "=C9-C10", "=D9-D10", f"={lalu('5521')}", "SUBTOTAL"), # 11
        ("5522", "Biaya Tenaga Kerja Langsung (BTKL)", f"={net_d('5522','AP','AQ')}", f"={net_d('5522','AR','AS')}", f"={lalu('5522')}", "DATA"), # 12
        ("", "BIAYA OVERHEAD PABRIK (BOP)", None, None, None, "SECTION"),                                        # 13
        ("5531", "BOP - Bahan Penolong", f"={net_d('5531','AP','AQ')}", f"={net_d('5531','AR','AS')}", f"={lalu('5531')}", "DATA"), # 14
        ("5532", "BOP - Listrik, Air & Utilitas Pabrik", f"={net_d('5532','AP','AQ')}", f"={net_d('5532','AR','AS')}", f"={lalu('5532')}", "DATA"), # 15
        ("5533", "BOP - Penyusutan Mesin & Pabrik", f"={net_d('5533','AP','AQ')}", f"={net_d('5533','AR','AS')}", f"={lalu('5533')}", "DATA"), # 16
        ("5534", "BOP - Pemeliharaan Mesin Pabrik", f"={net_d('5534','AP','AQ')}", f"={net_d('5534','AR','AS')}", f"={lalu('5534')}", "DATA"), # 17
        ("5535", "BOP - Overhead Pabrik Lainnya", f"={net_d('5535','AP','AQ')}", f"={net_d('5535','AR','AS')}", f"={lalu('5535')}", "DATA"), # 18
        ("", "Total Biaya Overhead Pabrik (BOP)", "=SUM(C14:C18)", "=SUM(D14:D18)", "=SUM(F14:F18)", "SUBTOTAL"), # 19
        ("", "TOTAL BIAYA PRODUKSI (Bahan + BTKL + BOP)", "=C11+C12+C19", "=D11+D12+D19", "=F11+F12+F19", "SUBTOTAL"), # 20
        ("1153", "Persediaan Barang Dalam Proses (WIP) Awal", f"={val_kk('1153','AU')}", f"={val_kk('1153','E')}", 0, "DATA"), # 21
        ("1153", "Persediaan Barang Dalam Proses (WIP) Akhir", f"={val_kk('1153','AT')}", f"={val_kk('1153','AT')}", f"={lalu('1153')}", "DATA"), # 22
        ("", "HARGA POKOK PRODUKSI (COGM)", "=C20+C21-C22", "=D20+D21-D22", "=F20+F21-F22", "SUBTOTAL"),         # 23
        ("1154", "Persediaan Barang Jadi Awal", f"={val_kk('1154','AU')}", f"={val_kk('1154','E')}", 0, "DATA"),  # 24
        ("1154", "Persediaan Barang Jadi Akhir", f"={val_kk('1154','AT')}", f"={val_kk('1154','AT')}", f"={lalu('1154')}", "DATA"), # 25
        ("", "HARGA POKOK PENJUALAN (HPP / COGS)", "=C23+C24-C25", "=D23+D24-D25", "=F23+F24-F25", "GRAND"),     # 26
    ]
    for idx, (kode, uraian, f_bln, f_akum, f_lalu, kind) in enumerate(spec, start=6):
        ws.cell(row=idx, column=1, value=kode)
        ws.cell(row=idx, column=2, value=uraian)
        if kind == "SECTION":
            for c_i in range(1, 7):
                ws.cell(row=idx, column=c_i).font = FONT_SECTION
                ws.cell(row=idx, column=c_i).fill = FILL_SECTION
        else:
            ws.cell(row=idx, column=3, value=f_bln).number_format = FMT_NUM
            ws.cell(row=idx, column=4, value=f_akum).number_format = FMT_NUM
            ws.cell(row=idx, column=5, value=f"={pct(idx)}").number_format = FMT_PCT
            ws.cell(row=idx, column=6, value=f_lalu).number_format = FMT_NUM
            is_bold = kind in ("SUBTOTAL", "GRAND")
            for c_i in range(1, 7):
                cell = ws.cell(row=idx, column=c_i)
                cell.font = FONT_BOLD if is_bold else FONT_BODY
                cell.border = BORDER_TOTAL if kind == "GRAND" else BORDER_DATA
                if is_bold:
                    cell.fill = FILL_TOTAL
    return {"pakai_bb": 11, "cogm": 23, "hpp_total": 26}


def build_laba_rugi_modul(wb, modul: str, coa_list: list, beban_rows: dict, hpp_prod_rows: dict | None = None):
    ws = setup_sheet(wb, "LABA_RUGI", "LAPORAN")
    add_report_header(ws, "LAPORAN LABA RUGI")
    style_header_row(ws, 5, ["Kode_Akun", "Uraian", "Bulan_Ini", "Akumulasi", "%_Penjualan", "Tahun_Lalu"], [13, 42, 18, 18, 14, 18])
    set_period_headers(ws, 6)

    def net_kredit(kode: str, col_d: str, col_k: str) -> str:
        return f'SUMIFS(KK_NRC!${col_k}$2:${col_k}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")-SUMIFS(KK_NRC!${col_d}$2:${col_d}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def net_debet(kode: str, col_d: str, col_k: str) -> str:
        return f'SUMIFS(KK_NRC!${col_d}$2:${col_d}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")-SUMIFS(KK_NRC!${col_k}$2:${col_k}${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def lalu(kode: str) -> str:
        return f'SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},"{kode}")'

    if modul == "DAGANG":
        rows_spec = [
            ("5501", "Hasil Penjualan", f"={net_kredit('5501','AP','AQ')}", f"={net_kredit('5501','AR','AS')}", f"={lalu('5501')}", False), # 6
            ("5502", "Retur & Potongan Penjualan", f"={net_debet('5502','AP','AQ')}", f"={net_debet('5502','AR','AS')}", f"={lalu('5502')}", False), # 7
            ("", "PENJUALAN BERSIH", "=C6-C7", "=D6-D7", "=F6-F7", True), # 8
            ("5511", "Beban Pokok Penjualan", f"={net_debet('5511','AP','AQ')}", f"={net_debet('5511','AR','AS')}", f"={lalu('5511')}", False), # 9
            ("", "LABA KOTOR", "=C8-C9", "=D8-D9", "=F8-F9", True), # 10
            ("66xx", "Beban Operasional", f"=BEBAN!C{beban_rows['ops_total']}", f"=BEBAN!D{beban_rows['ops_total']}", f"=BEBAN!F{beban_rows['ops_total']}", False), # 11
            ("77xx", "Beban Umum & Administrasi", f"=BEBAN!C{beban_rows['adm_total']}", f"=BEBAN!D{beban_rows['adm_total']}", f"=BEBAN!F{beban_rows['adm_total']}", False), # 12
            ("", "JUMLAH BEBAN USAHA", "=C11+C12", "=D11+D12", "=F11+F12", True), # 13
            ("", "LABA USAHA", "=C10-C13", "=D10-D13", "=F10-F13", True), # 14
        ]
        hpp_row_idx = 9
        beban_tot_row_idx = 13
        laba_usaha_row_idx = 14
    elif modul == "MANUFAKTUR":
        assert hpp_prod_rows is not None
        hr = hpp_prod_rows["hpp_total"]
        rows_spec = [
            ("5501", "Hasil Penjualan Barang Jadi", f"={net_kredit('5501','AP','AQ')}", f"={net_kredit('5501','AR','AS')}", f"={lalu('5501')}", False), # 6
            ("5502", "Retur & Potongan Penjualan", f"={net_debet('5502','AP','AQ')}", f"={net_debet('5502','AR','AS')}", f"={lalu('5502')}", False), # 7
            ("", "PENJUALAN BERSIH", "=C6-C7", "=D6-D7", "=F6-F7", True), # 8
            ("5521-42", "Harga Pokok Penjualan (Dari HPP_PRODUKSI)", f"=HPP_PRODUKSI!C{hr}", f"=HPP_PRODUKSI!D{hr}", f"=HPP_PRODUKSI!F{hr}", False), # 9
            ("", "LABA KOTOR", "=C8-C9", "=D8-D9", "=F8-F9", True), # 10
            ("66xx", "Beban Operasional", f"=BEBAN!C{beban_rows['ops_total']}", f"=BEBAN!D{beban_rows['ops_total']}", f"=BEBAN!F{beban_rows['ops_total']}", False), # 11
            ("77xx", "Beban Umum & Administrasi", f"=BEBAN!C{beban_rows['adm_total']}", f"=BEBAN!D{beban_rows['adm_total']}", f"=BEBAN!F{beban_rows['adm_total']}", False), # 12
            ("", "JUMLAH BEBAN USAHA", "=C11+C12", "=D11+D12", "=F11+F12", True), # 13
            ("", "LABA USAHA", "=C10-C13", "=D10-D13", "=F10-F13", True), # 14
        ]
        hpp_row_idx = 9
        beban_tot_row_idx = 13
        laba_usaha_row_idx = 14
    else:  # JASA
        rows_spec = [
            ("5501", "Pendapatan Jasa", f"={net_kredit('5501','AP','AQ')}", f"={net_kredit('5501','AR','AS')}", f"={lalu('5501')}", False), # 6
            ("5502", "Potongan / Diskon Jasa", f"={net_debet('5502','AP','AQ')}", f"={net_debet('5502','AR','AS')}", f"={lalu('5502')}", False), # 7
            ("", "PENDAPATAN JASA BERSIH", "=C6-C7", "=D6-D7", "=F6-F7", True), # 8
            ("5511", "Beban Tenaga Ahli / Honor Proyek", f"={net_debet('5511','AP','AQ')}", f"={net_debet('5511','AR','AS')}", f"={lalu('5511')}", False), # 9
            ("5512", "Beban Bahan & Alat Proyek", f"={net_debet('5512','AP','AQ')}", f"={net_debet('5512','AR','AS')}", f"={lalu('5512')}", False), # 10
            ("5513", "Beban Subkontraktor & Proyek Lainnya", f"={net_debet('5513','AP','AQ')}", f"={net_debet('5513','AR','AS')}", f"={lalu('5513')}", False), # 11
            ("", "TOTAL BEBAN LANGSUNG JASA", "=SUM(C9:C11)", "=SUM(D9:D11)", "=SUM(F9:F11)", True), # 12
            ("", "LABA KOTOR JASA", "=C8-C12", "=D8-D12", "=F8-F12", True), # 13
            ("66xx", "Beban Operasional", f"=BEBAN!C{beban_rows['ops_total']}", f"=BEBAN!D{beban_rows['ops_total']}", f"=BEBAN!F{beban_rows['ops_total']}", False), # 14
            ("77xx", "Beban Umum & Administrasi", f"=BEBAN!C{beban_rows['adm_total']}", f"=BEBAN!D{beban_rows['adm_total']}", f"=BEBAN!F{beban_rows['adm_total']}", False), # 15
            ("", "JUMLAH BEBAN USAHA", "=C14+C15", "=D14+D15", "=F14+F15", True), # 16
            ("", "LABA USAHA", "=C13-C16", "=D13-D16", "=F13-F16", True), # 17
        ]
        hpp_row_idx = 12
        beban_tot_row_idx = 16
        laba_usaha_row_idx = 17

    lain_accounts = [c for c in coa_list if c[2] == "Pendapatan/Beban Lain-lain"]
    lain_start = 6 + len(rows_spec)
    for kode, nama, _, _, norm, _ in lain_accounts:
        rows_spec.append((
            kode,
            nama,
            f"={net_kredit(kode,'AP','AQ')}",
            f"={net_kredit(kode,'AR','AS')}",
            f"={'+' if norm == 'K' else '-'}{lalu(kode)}",
            False,
        ))
    lain_end = lain_start + len(lain_accounts) - 1
    tot_lain_row = lain_end + 1
    rows_spec.append(("", "JUMLAH PENDAPATAN / (BEBAN) LAIN-LAIN", f"=SUM(C{lain_start}:C{lain_end})", f"=SUM(D{lain_start}:D{lain_end})", f"=SUM(F{lain_start}:F{lain_end})", True))

    lbt_row = tot_lain_row + 1
    rows_spec.append(("", "LABA SEBELUM PAJAK", f"=C{laba_usaha_row_idx}+C{tot_lain_row}", f"=D{laba_usaha_row_idx}+D{tot_lain_row}", f"=F{laba_usaha_row_idx}+F{tot_lain_row}", True))

    tax_row = lbt_row + 1
    rows_spec.append(("4414", "Taksiran Pajak Penghasilan (PPh Badan)", f"={net_debet('4414','AP','AQ')}", f"={net_debet('4414','AR','AS')}", f"={lalu('4414')}", False))

    net_row = tax_row + 1
    rows_spec.append(("", "LABA BERSIH SETELAH PAJAK", f"=C{lbt_row}-C{tax_row}", f"=D{lbt_row}-D{tax_row}", f"=F{lbt_row}-F{tax_row}", True))

    for offset, (kode, uraian, f_bln, f_akum, f_lalu, is_bold) in enumerate(rows_spec):
        r = 6 + offset
        ws.cell(row=r, column=1, value=kode)
        ws.cell(row=r, column=2, value=uraian)
        ws.cell(row=r, column=3, value=f_bln).number_format = FMT_NUM
        ws.cell(row=r, column=4, value=f_akum).number_format = FMT_NUM
        ws.cell(row=r, column=5, value=f"={pct(r)}").number_format = FMT_PCT
        ws.cell(row=r, column=6, value=f_lalu).number_format = FMT_NUM
        for c_i in range(1, 7):
            cell = ws.cell(row=r, column=c_i)
            cell.font = FONT_BOLD if is_bold else FONT_BODY
            cell.border = BORDER_TOTAL if r == net_row else BORDER_DATA
            if is_bold:
                cell.fill = FILL_TOTAL

    return {
        "penjualan_bersih": 8,
        "hpp_or_langsung": hpp_row_idx,
        "beban_usaha": beban_tot_row_idx,
        "laba_usaha": laba_usaha_row_idx,
        "lbt": lbt_row,
        "pajak": tax_row,
        "laba_bersih": net_row,
    }


def build_neraca_modul(wb, modul: str, lr_rows: dict):
    ws = setup_sheet(wb, "NERACA", "LAPORAN")
    add_report_header(ws, "LAPORAN POSISI KEUANGAN (NERACA)", "posisi")
    style_header_row(ws, 5, ["Kode_Akun", "Uraian", "Periode_Ini", "Tahun_Lalu", "Akhir_Bulan_Lalu"], [13, 44, 20, 20, 20])
    ws["C5"] = f'="Per "&{TGL_AKHIR}'
    ws["D5"] = '="Per 31 Desember "&(PROFIL!$B$12-1)'
    ws["E5"] = f'="Per "&{TGL_BULAN_LALU}'
    laba_bln_lalu = f"=LABA_RUGI!D{lr_rows['laba_bersih']}-LABA_RUGI!C{lr_rows['laba_bersih']}"

    def ke_bulan_lalu(f: str) -> str:
        # Kolom E = rumus kolom C dengan saldo awal bulan (KK_NRC AU = saldo akhir bulan lalu).
        return re.sub(r"(?<![A-Z$!])C(\d+)", r"E\1", f.replace("$AT$", "$AU$"))

    def saldo_d(kode: str) -> str:
        return f'SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def saldo_k(kode: str) -> str:
        return f'-SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def sum_sub_d(sub: str) -> str:
        return f'SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},COA!$D$2:$D${COA_MAX_ROW},"{sub}")'

    def sum_sub_k(sub: str) -> str:
        return f'-SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},COA!$D$2:$D${COA_MAX_ROW},"{sub}")'

    def lalu_sub(sub: str) -> str:
        return f'SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$D$2:$D${COA_MAX_ROW},"{sub}")'

    def lalu_kode(kode: str) -> str:
        return f'SUMIFS(COA!$G$2:$G${COA_MAX_ROW},COA!$A$2:$A${COA_MAX_ROW},"{kode}")'

    spec = [
        ("", "AKTIVA LANCAR", None, None, "SECTION", None),
        ("1101/111x", "Kas & Setara Kas", f"={sum_sub_d('Kas & Setara Kas')}", f"={lalu_sub('Kas & Setara Kas')}", "DATA", "kas_bank"),
        ("1109", "Ayat Silang", f"={saldo_d('1109')}", f"={lalu_kode('1109')}", "DATA", None),
        ("113x", "Piutang Usaha", f"={sum_sub_d('Piutang Usaha')}", f"={lalu_sub('Piutang Usaha')}", "DATA", "piutang"),
        ("1141-43", "Piutang Lainnya", f"={sum_sub_d('Piutang Lainnya')}", f"={lalu_sub('Piutang Lainnya')}", "DATA", None),
        ("1147-52", "Pajak Dibayar Dimuka", f"={sum_sub_d('Pajak Dibayar Dimuka')}", f"={lalu_sub('Pajak Dibayar Dimuka')}", "DATA", None),
    ]
    if modul == "DAGANG":
        spec.append(("1151", "Persediaan Barang Dagang", f"={saldo_d('1151')}", f"={lalu_kode('1151')}", "DATA", "persediaan_bb"))
    elif modul == "MANUFAKTUR":
        spec.append(("1151", "Persediaan Bahan Baku", f"={saldo_d('1151')}", f"={lalu_kode('1151')}", "DATA", "persediaan_bb"))
        spec.append(("1153", "Persediaan Barang Dalam Proses (WIP)", f"={saldo_d('1153')}", f"={lalu_kode('1153')}", "DATA", "persediaan_wip"))
        spec.append(("1154", "Persediaan Barang Jadi", f"={saldo_d('1154')}", f"={lalu_kode('1154')}", "DATA", "persediaan_fg"))

    al_start = 7
    al_end = 6 + len(spec) - 1
    spec.append(("", "JUMLAH AKTIVA LANCAR", f"=SUM(C{al_start}:C{al_end})", f"=SUM(D{al_start}:D{al_end})", "SUBTOTAL", "aktiva_lancar"))

    spec.append(("", "ASET TETAP", None, None, "SECTION", None))
    at_start = 6 + len(spec)
    spec.append(("2210", "Tanah", f"={saldo_d('2210')}", f"={lalu_kode('2210')}", "DATA", None))
    spec.append(("2220", "Bangunan", f"={saldo_d('2220')}", f"={lalu_kode('2220')}", "DATA", None))
    if modul == "MANUFAKTUR":
        spec.append(("2225", "Mesin & Peralatan Pabrik", f"={saldo_d('2225')}", f"={lalu_kode('2225')}", "DATA", None))
    spec.append(("2230", "Kendaraan", f"={saldo_d('2230')}", f"={lalu_kode('2230')}", "DATA", None))
    spec.append(("2240", "Inventaris Kantor", f"={saldo_d('2240')}", f"={lalu_kode('2240')}", "DATA", None))
    at_end = 6 + len(spec) - 1
    hp_row = 6 + len(spec)
    spec.append(("", "Harga Perolehan Aset Tetap", f"=SUM(C{at_start}:C{at_end})", f"=SUM(D{at_start}:D{at_end})", "SUBTOTAL", "harga_perolehan"))
    akum_row = 6 + len(spec)
    spec.append(("2221-41", "Akumulasi Penyusutan Aset Tetap", f"={sum_sub_d('Akumulasi Penyusutan')}", f"=-({lalu_sub('Akumulasi Penyusutan')})", "DATA", "akum_peny"))
    nb_row = 6 + len(spec)
    spec.append(("", "NILAI BUKU ASET TETAP", f"=C{hp_row}+C{akum_row}", f"=D{hp_row}+D{akum_row}", "SUBTOTAL", "nilai_buku"))
    al_tot_row = 6 + al_end - al_start + 1  # find via key below
    spec.append(("", "TOTAL AKTIVA", f"=C{6 + (al_end - 6) + 1}+C{nb_row}", f"=D{6 + (al_end - 6) + 1}+D{nb_row}", "GRAND", "total_aktiva"))
    spec.append(("", "", None, None, "BLANK", None))

    spec.append(("", "KEWAJIBAN LANCAR", None, None, "SECTION", None))
    kw_start = 6 + len(spec)
    spec.append(("3331", "Hutang Usaha", f"={saldo_k('3331')}", f"={lalu_kode('3331')}", "DATA", "hutang_usaha"))
    spec.append(("339x", "Hutang Pajak", f"={sum_sub_k('Hutang Pajak')}", f"={lalu_sub('Hutang Pajak')}", "DATA", "hutang_pajak"))
    spec.append(("334x", "Hutang Lainnya & Biaya YMH Dibayar", f"={sum_sub_k('Hutang Lainnya')}", f"={lalu_sub('Hutang Lainnya')}", "DATA", None))
    kw_end = 6 + len(spec) - 1
    kw_tot_row = 6 + len(spec)
    spec.append(("", "JUMLAH KEWAJIBAN LANCAR", f"=SUM(C{kw_start}:C{kw_end})", f"=SUM(D{kw_start}:D{kw_end})", "SUBTOTAL", "kewajiban"))

    spec.append(("", "EKUITAS", None, None, "SECTION", None))
    eq_start = 6 + len(spec)
    spec.append(("4401", "Modal Disetor", f"={saldo_k('4401')}", f"={lalu_kode('4401')}", "DATA", "modal"))
    spec.append(("4402", "Tambahan Modal", f"={saldo_k('4402')}", f"={lalu_kode('4402')}", "DATA", "tambahan_modal"))
    spec.append(("4410", "Saldo Laba", f"={saldo_k('4410')}", f"={lalu_kode('4410')}", "DATA", "saldo_laba"))
    spec.append(("4420", "Prive (Pengurang)", f"={saldo_k('4420')}", f"=-({lalu_kode('4420')})", "DATA", "prive"))
    spec.append(("", "Laba / (Rugi) Tahun Berjalan", f"=LABA_RUGI!D{lr_rows['laba_bersih']}", f"=LABA_RUGI!F{lr_rows['laba_bersih']}", "DATA", "laba_berjalan"))
    eq_end = 6 + len(spec) - 1
    eq_tot_row = 6 + len(spec)
    spec.append(("", "JUMLAH EKUITAS", f"=SUM(C{eq_start}:C{eq_end})", f"=SUM(D{eq_start}:D{eq_end})", "SUBTOTAL", "ekuitas"))
    pasiva_row = 6 + len(spec)
    tot_aktiva_row = nb_row + 1
    spec.append(("", "TOTAL KEWAJIBAN & EKUITAS", f"=C{kw_tot_row}+C{eq_tot_row}", f"=D{kw_tot_row}+D{eq_tot_row}", "GRAND", "total_pasiva"))
    spec.append(("", "KONTROL SELISIH NERACA (Harus 0)", f"=ROUND(C{tot_aktiva_row}-C{pasiva_row},2)", f"=ROUND(D{tot_aktiva_row}-D{pasiva_row},2)", "SUBTOTAL", "selisih"))

    row_map = {}
    for offset, (kode, uraian, f_ini, f_lalu, kind, key) in enumerate(spec):
        idx = 6 + offset
        if key:
            row_map[key] = idx
        if kind == "BLANK":
            continue
        ws.cell(row=idx, column=1, value=kode)
        ws.cell(row=idx, column=2, value=uraian)
        if kind == "SECTION":
            for c_i in range(1, 6):
                ws.cell(row=idx, column=c_i).font = FONT_SECTION
                ws.cell(row=idx, column=c_i).fill = FILL_SECTION
        else:
            ws.cell(row=idx, column=3, value=f_ini).number_format = FMT_NUM
            ws.cell(row=idx, column=4, value=f_lalu).number_format = FMT_NUM
            f_e = laba_bln_lalu if key == "laba_berjalan" else ke_bulan_lalu(f_ini)
            ws.cell(row=idx, column=5, value=f_e).number_format = FMT_NUM
            is_bold = kind in ("SUBTOTAL", "GRAND")
            for c_i in range(1, 6):
                cell = ws.cell(row=idx, column=c_i)
                cell.font = FONT_BOLD if is_bold else FONT_BODY
                cell.border = BORDER_TOTAL if kind == "GRAND" else BORDER_DATA
                if is_bold:
                    cell.fill = FILL_TOTAL
    return row_map


def build_calk_modul(wb, modul: str, nrc_rows: dict, lr_rows: dict):
    """CALK tahunan: kalimat template + angka yang ditarik dari NERACA/LABA_RUGI (disembunyikan untuk laporan bulanan)."""
    ws = setup_sheet(wb, "CALK", "LAPORAN")
    add_report_header(ws, "CATATAN ATAS LAPORAN KEUANGAN", "tahunan")
    style_header_row(ws, 5, ["No", "Pos / Keterangan", "Nilai"], [8, 90, 20])
    ws.column_dimensions["B"].width = 90

    def saldo_d(kode: str) -> str:
        return f'SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def saldo_k(kode: str) -> str:
        return f'-SUMIFS(KK_NRC!$AT$2:$AT${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    def nama(kode: str) -> str:
        return f'=IFERROR(INDEX(COA!$B$2:$B${COA_MAX_ROW},MATCH("{kode}",COA!$A$2:$A${COA_MAX_ROW},0)),"{kode}")'

    def rp(ref: str) -> str:
        return f'"Rp "&TEXT({ref},"#,##0")'

    per = '"31 Desember "&PROFIL!$B$12'
    nrc = lambda key: f"NERACA!C{nrc_rows[key]}"
    lr = lambda key: f"LABA_RUGI!D{lr_rows[key]}"
    kalimat = lambda teks: ("", teks, None, False)
    persediaan_kebijakan = {
        "DAGANG": "Persediaan barang dagangan dinilai sebesar harga perolehan dengan metode rata-rata tertimbang yang dihitung setiap bulan.",
        "MANUFAKTUR": "Persediaan bahan baku, barang dalam proses, dan barang jadi dinilai sebesar harga perolehan dengan metode rata-rata tertimbang.",
    }
    pendapatan_kebijakan = ("Pendapatan jasa diakui pada saat jasa selesai diberikan kepada pelanggan." if modul == "JASA"
                            else "Pendapatan penjualan diakui pada saat barang diserahkan kepada pelanggan.")

    spec = [
        ("1.", "UMUM", None, True),
        kalimat('=PROFIL!B3&" (""Perusahaan"") adalah wajib pajak dengan NPWP "&PROFIL!B4&", berkedudukan di "&PROFIL!B6&", "&PROFIL!B7&IF(PROFIL!B28="","",", dengan kegiatan usaha "&LOWER(PROFIL!B28))&"."'),
        kalimat('="Laporan keuangan ini disusun untuk tahun buku yang berakhir pada tanggal "&' + per + '&" dan ditandatangani oleh "&PROFIL!B13&" selaku "&PROFIL!B14&"."'),
        ("2.", "IKHTISAR KEBIJAKAN AKUNTANSI", None, True),
        ("a.", "Laporan keuangan disusun berdasarkan konsep harga perolehan dengan dasar akrual, dalam mata uang Rupiah.", None, False),
    ]
    if modul in persediaan_kebijakan:
        spec.append(("b.", persediaan_kebijakan[modul], None, False))
    spec.extend([
        ("c." if modul in persediaan_kebijakan else "b.", "Aset tetap dicatat sebesar harga perolehan dikurangi akumulasi penyusutan. Penyusutan dihitung dengan metode garis lurus sesuai tarif per kelompok aset dan dibebankan setiap bulan.", None, False),
        ("d." if modul in persediaan_kebijakan else "c.", pendapatan_kebijakan + " Beban diakui pada saat terjadinya.", None, False),
        ("3.", "KAS DAN SETARA KAS", f"={nrc('kas_bank')}", True),
        kalimat(f'="Saldo kas dan setara kas per "&{per}&" sebesar "&{rp(nrc("kas_bank"))}&", dengan rincian:"'),
        ("", nama("1101"), f"={saldo_d('1101')}", False),
        ("", nama("1111"), f"={saldo_d('1111')}", False),
        ("", nama("1112"), f"={saldo_d('1112')}", False),
        ("4.", "PIUTANG USAHA", f"={nrc('piutang')}", True),
        kalimat(f'="Piutang usaha merupakan tagihan kepada pelanggan yang belum dilunasi per "&{per}&" sebesar "&{rp(nrc("piutang"))}&". Manajemen berpendapat seluruh piutang dapat ditagih sehingga tidak dibentuk cadangan kerugian piutang."'),
    ])
    no = 5
    if modul == "DAGANG":
        spec.extend([
            (f"{no}.", "PERSEDIAAN", f"={nrc('persediaan_bb')}", True),
            kalimat(f'="Persediaan barang dagangan per "&{per}&" sebesar "&{rp(nrc("persediaan_bb"))}&", dinilai dengan metode rata-rata tertimbang."'),
        ])
        no += 1
    elif modul == "MANUFAKTUR":
        tot = f"{nrc('persediaan_bb')}+{nrc('persediaan_wip')}+{nrc('persediaan_fg')}"
        spec.extend([
            (f"{no}.", "PERSEDIAAN", f"={tot}", True),
            kalimat(f'="Persediaan per "&{per}&" sebesar "&{rp(tot)}&", dengan rincian:"'),
            ("", "Persediaan Bahan Baku", f"={nrc('persediaan_bb')}", False),
            ("", "Persediaan Barang Dalam Proses", f"={nrc('persediaan_wip')}", False),
            ("", "Persediaan Barang Jadi", f"={nrc('persediaan_fg')}", False),
        ])
        no += 1
    spec.extend([
        (f"{no}.", "ASET TETAP", f"={nrc('nilai_buku')}", True),
        kalimat(f'="Aset tetap per "&{per}&" terdiri dari harga perolehan "&{rp(nrc("harga_perolehan"))}&" dikurangi akumulasi penyusutan "&{rp("-" + nrc("akum_peny"))}&", sehingga nilai buku sebesar "&{rp(nrc("nilai_buku"))}&". Beban penyusutan tahun berjalan sebesar "&{rp("ASET_TETAP!N" + str(ASET_MAX_ROW + 1))}&"."'),
        ("", "Harga perolehan", f"={nrc('harga_perolehan')}", False),
        ("", "Akumulasi penyusutan", f"={nrc('akum_peny')}", False),
        (f"{no + 1}.", "HUTANG USAHA", f"={nrc('hutang_usaha')}", True),
        kalimat(f'="Hutang usaha merupakan kewajiban kepada pemasok yang belum dibayar per "&{per}&" sebesar "&{rp(nrc("hutang_usaha"))}&"."'),
        (f"{no + 2}.", "HUTANG PAJAK", f"={nrc('hutang_pajak')}", True),
        kalimat(f'="Hutang pajak per "&{per}&" sebesar "&{rp(nrc("hutang_pajak"))}&", dengan rincian:"'),
        ("", "Hutang PPh Pasal 21", f"={saldo_k('3393')}", False),
        ("", "Hutang PPh Pasal 23", f"={saldo_k('3395')}", False),
        ("", "Hutang PPh Pasal 25", f"={saldo_k('3391')}", False),
        ("", "Hutang PPh Pasal 29", f"={saldo_k('3392')}", False),
        ("", "Hutang PPN", f"={saldo_k('3394')}", False),
        ("", "Hutang PPh Pasal 4(2)", f"={saldo_k('3396')}", False),
        (f"{no + 3}.", "EKUITAS", f"={nrc('ekuitas')}", True),
        kalimat(f'="Jumlah ekuitas per "&{per}&" sebesar "&{rp(nrc("ekuitas"))}&", terdiri dari:"'),
        ("", "Modal disetor", f"={nrc('modal')}", False),
        ("", "Tambahan modal", f"={nrc('tambahan_modal')}", False),
        ("", "Saldo laba", f"={nrc('saldo_laba')}", False),
        ("", "Prive", f"={nrc('prive')}", False),
        ("", "Laba / (rugi) tahun berjalan", f"={lr('laba_bersih')}", False),
        (f"{no + 4}.", "PENDAPATAN" if modul == "JASA" else "PENJUALAN", f"={lr('penjualan_bersih')}", True),
        kalimat(f'="Pendapatan bersih untuk tahun yang berakhir "&{per}&" sebesar "&{rp(lr("penjualan_bersih"))}&"."'),
        (f"{no + 5}.", "BEBAN LANGSUNG JASA" if modul == "JASA" else "BEBAN POKOK PENJUALAN", f"={lr('hpp_or_langsung')}", True),
        kalimat(f'="Jumlahnya sebesar "&{rp(lr("hpp_or_langsung"))}&" atau "&TEXT(IF({lr("penjualan_bersih")}=0,0,{lr("hpp_or_langsung")}/{lr("penjualan_bersih")}),"0.0%")&" dari pendapatan bersih."'),
        (f"{no + 6}.", "BEBAN USAHA", f"={lr('beban_usaha')}", True),
        kalimat(f'="Beban usaha tahun berjalan sebesar "&{rp(lr("beban_usaha"))}&", rinciannya disajikan pada laporan Rincian Beban Usaha."'),
        (f"{no + 7}.", "LABA BERSIH", f"={lr('laba_bersih')}", True),
        kalimat(f'="Laba bersih setelah pajak tahun berjalan sebesar "&{rp(lr("laba_bersih"))}&", setelah dikurangi taksiran PPh Badan "&{rp(lr("pajak"))}&"."'),
    ])
    for idx, (no_, ket, val, is_bold) in enumerate(spec, start=6):
        ws.cell(row=idx, column=1, value=no_)
        c2 = ws.cell(row=idx, column=2, value=ket)
        c2.alignment = Alignment(wrap_text=True, vertical="top")
        c3 = ws.cell(row=idx, column=3, value=val)
        if val is not None:
            c3.number_format = FMT_NUM
        for c_i in range(1, 4):
            cell = ws.cell(row=idx, column=c_i)
            cell.font = FONT_BOLD if is_bold else FONT_BODY
            cell.border = BORDER_DATA
            if is_bold:
                cell.fill = FILL_TOTAL


def build_cek_kesehatan_modul(wb, modul: str, kk_total_row: int, aset_total_row: int, nrc_rows: dict, lr_rows: dict, ekuitas_rows: dict, mutasi_rows: dict, beban_rows: dict, extra: dict):
    ws = setup_sheet(wb, "CEK_KESEHATAN", "LAPORAN")
    add_report_header(ws, "INDIKATOR KESEHATAN & REKONSILIASI OTOMATIS LAPORAN")
    style_header_row(ws, 5, ["No", "Pemeriksaan", "Nilai_A", "Nilai_B", "Selisih", "Status"], [6, 50, 18, 18, 16, 14])

    def jml_aktiva_status(tab: str) -> tuple[str, str]:
        d = f'SUMIFS({tab}!$G$2:$G${INPUT_MAX_ROW},{tab}!$I$2:$I${INPUT_MAX_ROW},"Aktif")'
        k = f'SUMIFS({tab}!$H$2:$H${INPUT_MAX_ROW},{tab}!$I$2:$I${INPUT_MAX_ROW},"Aktif")'
        return f"={d}", f"={k}"

    def net_d_kk(kode: str) -> str:
        return f'SUMIFS(KK_NRC!$AR$2:$AR${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")-SUMIFS(KK_NRC!$AS$2:$AS${COA_MAX_ROW},KK_NRC!$A$2:$A${COA_MAX_ROW},"{kode}")'

    kas_d, kas_k = jml_aktiva_status("KAS")
    bnk_d, bnk_k = jml_aktiva_status("BANK")
    jm_d, jm_k = jml_aktiva_status("JM")

    peny_kk_expr = f"={net_d_kk('7791')}+{net_d_kk('7792')}+{net_d_kk('7793')}"
    if modul == "MANUFAKTUR":
        peny_kk_expr = f"={net_d_kk('5533')}+{net_d_kk('7791')}+{net_d_kk('7792')}+{net_d_kk('7793')}"

    checks = [
        ("Neraca Seimbang (Total Aktiva = Total Kewajiban & Ekuitas)",
         f"=NERACA!C{nrc_rows['total_aktiva']}", f"=NERACA!C{nrc_rows['total_pasiva']}"),
        ("Laba Bersih LR = Penambahan Laba di Laporan Ekuitas",
         f"=LABA_RUGI!D{lr_rows['laba_bersih']}", f"=EKUITAS!D{ekuitas_rows['laba_row']}"),
        ("Saldo Akhir MUTASI_KAS = Kas & Setara Kas di NERACA",
         f"=MUTASI_KAS!D{mutasi_rows['saldo_akhir']}", f"=NERACA!C{nrc_rows['kas_bank']}"),
        ("Penyusutan ASET_TETAP = Beban Penyusutan di Buku Besar (KK_NRC)",
         f"=ASET_TETAP!N{aset_total_row}", peny_kk_expr),
        ("Jurnal KAS Seimbang (Total Debet = Total Kredit Aktif)", kas_d, kas_k),
        ("Jurnal BANK Seimbang (Total Debet = Total Kredit Aktif)", bnk_d, bnk_k),
        ("Jurnal JM Seimbang (Total Debet = Total Kredit Aktif)", jm_d, jm_k),
        ("KK_NRC Saldo Awal & Saldo Desember Seimbang (Harus 0)",
         f"=KK_NRC!E{kk_total_row}", f"=KK_NRC!AO{kk_total_row}"),
        ("KK_NRC Kontrol Selisih Akumulasi Tahunan (Harus 0)",
         f"=KK_NRC!AV{kk_total_row}", "=0"),
        ("Total Beban Usaha di BEBAN = Beban Usaha di LABA_RUGI",
         f"=BEBAN!D{beban_rows['grand_total']}", f"=LABA_RUGI!D{lr_rows['beban_usaha']}"),
        ("Saldo Akhir EKUITAS = Jumlah Ekuitas di NERACA",
         f"=EKUITAS!D{ekuitas_rows['akhir_row']}", f"=NERACA!C{nrc_rows['ekuitas']}"),
        ("Bulanan nyambung ke tahunan: mutasi debet Jan-Des di KK_NRC = total debet jurnal setahun",
         "=" + "+".join(f"KK_NRC!{get_column_letter(6 + (m - 1) * 3)}{kk_total_row}" for m in range(1, 13)),
         "=" + "+".join(
             f'SUMIFS({t}!$G$2:$G${INPUT_MAX_ROW},{t}!$B$2:$B${INPUT_MAX_ROW},">="&PROFIL!$B$19,{t}!$B$2:$B${INPUT_MAX_ROW},"<="&PROFIL!$B$20,{t}!$I$2:$I${INPUT_MAX_ROW},"Aktif")'
             for t in ("KAS", "BANK", "JM"))),
        ("Neraca bulanan nyambung: total aset akhir bulan lalu (NERACA) = saldo bulan sebelumnya di KK_NRC",
         f"=NERACA!E{nrc_rows['total_aktiva']}",
         "=" + "+".join(
             f'SUMIFS(INDEX(KK_NRC!$E$2:$AO${COA_MAX_ROW},0,3*IF(ISNUMBER(PROFIL!$B$16),PROFIL!$B$21-1,0)+1),COA!$C$2:$C${COA_MAX_ROW},"{k}")'
             for k in ("Aset Lancar", "Aset Tetap"))),
    ]

    if modul == "DAGANG":
        checks.insert(3, (
            "Total HPP di sheet HPP = Beban Pokok Penjualan (5511) di LR",
            "=HPP!D10",
            f"=LABA_RUGI!D{lr_rows['hpp_or_langsung']}",
        ))
    elif modul == "JASA":
        ptot = extra["proyek_total_row"]
        checks.insert(3, (
            "Konsistensi DAFTAR_PROYEK (Pendapatan - Beban = Laba Kotor)",
            f"=DAFTAR_PROYEK!H{ptot}-DAFTAR_PROYEK!L{ptot}",
            f"=DAFTAR_PROYEK!M{ptot}",
        ))
    elif modul == "MANUFAKTUR":
        hr = extra["hpp_prod_rows"]
        checks.insert(3, (
            "Pemakaian Bahan Baku di HPP_PRODUKSI = Akun 5521 di KK_NRC",
            f"=HPP_PRODUKSI!D{hr['pakai_bb']}",
            f"={net_d_kk('5521')}",
        ))
        checks.insert(4, (
            "HPP Penjualan di HPP_PRODUKSI = Total Akun Biaya Produksi (5521-5542) di KK_NRC",
            f"=HPP_PRODUKSI!D{hr['hpp_total']}",
            f"={net_d_kk('5521')}+{net_d_kk('5522')}+{net_d_kk('5531')}+{net_d_kk('5532')}+{net_d_kk('5533')}+{net_d_kk('5534')}+{net_d_kk('5535')}+{net_d_kk('5541')}+{net_d_kk('5542')}",
        ))

    for no, (desc, fa, fb) in enumerate(checks, start=1):
        idx = 5 + no
        ws.cell(row=idx, column=1, value=no).alignment = Alignment(horizontal="center")
        ws.cell(row=idx, column=2, value=desc)
        ws.cell(row=idx, column=3, value=fa).number_format = FMT_NUM
        ws.cell(row=idx, column=4, value=fb).number_format = FMT_NUM
        ws.cell(row=idx, column=5, value=f"=ROUND(C{idx}-D{idx},2)").number_format = FMT_DEC
        ws.cell(row=idx, column=6, value=f'=IF(ABS(E{idx})<=0.01,"HIJAU (OK)","MERAH (CEK)")').alignment = Alignment(horizontal="center")
        for c_i in range(1, 7):
            ws.cell(row=idx, column=c_i).font = FONT_BOLD if c_i == 6 else FONT_BODY
            ws.cell(row=idx, column=c_i).border = BORDER_DATA


# ==============================================================================
# GENERATOR PER VARIAN
# ==============================================================================
def build_variant(modul: str, out_path: str):
    coa_list = get_coa_for_modul(modul)
    wb = openpyxl.Workbook()
    default_ws = wb.active

    # 1. MASTER
    build_profil(wb, modul)
    build_coa(wb, coa_list)
    if modul == "DAGANG":
        item_sheet = build_master_item(wb, include_jenis_item=False)
    elif modul == "MANUFAKTUR":
        item_sheet = build_master_item(wb, include_jenis_item=True)
    else:
        item_sheet = None

    # 2. INPUT
    if modul in ("DAGANG", "MANUFAKTUR"):
        assert item_sheet is not None
        build_register_beli(wb, item_sheet)
        build_register_jual(wb, item_sheet)
    elif modul == "JASA":
        proyek_tot = build_daftar_proyek_jasa(wb)
    build_journal_sheet(wb, "KAS")
    build_journal_sheet(wb, "BANK")
    build_journal_sheet(wb, "JM")

    # 3. PROSES
    if modul == "DAGANG":
        build_mutasi_stok_dagang(wb)
    elif modul == "MANUFAKTUR":
        build_manufaktur_proses_sheets(wb)
    kk_total_row = build_kk_nrc(wb, len(coa_list))
    aset_total_row = build_aset_tetap(wb)
    build_penyesuaian(wb)

    # 4. LAPORAN
    hpp_prod_rows = None
    if modul == "DAGANG":
        build_hpp_dagang(wb)
    elif modul == "MANUFAKTUR":
        hpp_prod_rows = build_hpp_produksi(wb)

    beban_rows = build_beban(wb, coa_list)
    lr_rows = build_laba_rugi_modul(wb, modul, coa_list, beban_rows, hpp_prod_rows=hpp_prod_rows)
    ekuitas_rows = build_ekuitas(wb, lr_rows)
    nrc_rows = build_neraca_modul(wb, modul, lr_rows)
    mutasi_rows = build_mutasi_kas(wb)
    build_rekon_fiskal(wb, lr_rows)
    build_calk_modul(wb, modul, nrc_rows, lr_rows)

    extra = {}
    if modul == "JASA":
        extra["proyek_total_row"] = proyek_tot
    elif modul == "MANUFAKTUR":
        extra["hpp_prod_rows"] = hpp_prod_rows

    build_cek_kesehatan_modul(
        wb, modul, kk_total_row, aset_total_row, nrc_rows, lr_rows, ekuitas_rows, mutasi_rows, beban_rows, extra
    )

    # 5. SISTEM
    metode_stok = "TIDAK_ADA" if modul == "JASA" else "RATA_RATA"
    build_system_sheets(wb, modul, metode_stok)

    wb.remove(default_ws)
    wb.save(out_path)
    print(f"[{modul}] Generated {out_path} ({len(wb.sheetnames)} sheets): {wb.sheetnames}")


def main():
    out_dir = os.environ.get(
        "OUT_DIR",
        "/Users/kenneth/.gemini/antigravity/scratch/webapp-LK/v2_variants",
    )
    os.makedirs(out_dir, exist_ok=True)
    build_variant("DAGANG", os.path.join(out_dir, "Modul_Dagang.xlsx"))
    build_variant("JASA", os.path.join(out_dir, "Modul_Jasa.xlsx"))
    build_variant("MANUFAKTUR", os.path.join(out_dir, "Modul_Manufaktur.xlsx"))


if __name__ == "__main__":
    main()
