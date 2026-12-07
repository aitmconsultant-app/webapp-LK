"""Hitung ulang Dagang_TAHUNAN_TEST.xlsx dengan LibreOffice lalu cocokkan rumus template dengan hasil_harapan.json.
Jalankan setelah buat_dataset_dagang.py:  python3 cek_dataset_dagang.py
"""
import json, os, subprocess, tempfile
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
SOFFICE = '/Applications/LibreOffice.app/Contents/MacOS/soffice'
h = json.load(open(os.path.join(HERE, 'hasil_harapan.json')))
out = tempfile.mkdtemp()
subprocess.run([SOFFICE, '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', out,
                os.path.join(HERE, 'Dagang_TAHUNAN_TEST.xlsx')], check=True, capture_output=True)
wb = openpyxl.load_workbook(os.path.join(out, 'Dagang_TAHUNAN_TEST.xlsx'), data_only=True)
lr, nrc, n = wb['LABA_RUGI'], wb['NERACA'], h['NERACA']
cocok = [
    ('LR penjualan bersih', lr['D8'].value, h['LR']['penjualan_bersih']),
    ('LR HPP', lr['D9'].value, h['LR']['hpp']),
    ('LR laba kotor', lr['D10'].value, h['LR']['laba_kotor']),
    ('LR beban usaha', lr['D13'].value, h['LR']['beban_usaha']),
    ('LR laba usaha', lr['D14'].value, h['LR']['laba_usaha']),
    ('LR pendapatan/beban lain', lr['D22'].value, h['LR']['lain_lain']),
    ('LR laba sebelum pajak', lr['D23'].value, h['LR']['laba_sebelum_pajak']),
    ('LR PPh badan', lr['D24'].value, h['LR']['pph_badan']),
    ('LR laba bersih', lr['D25'].value, h['LR']['laba_bersih']),
    ('NRC kas & setara kas', nrc['C7'].value, n['kas_bank']),
    ('NRC ayat silang', nrc['C8'].value, n['ayat_silang']),
    ('NRC piutang usaha', nrc['C9'].value, n['piutang_usaha']),
    ('NRC piutang lainnya (uang muka beli)', nrc['C10'].value, n['uang_muka_pembelian']),
    ('NRC pajak dibayar dimuka', nrc['C11'].value, n['pajak_dibayar_dimuka']),
    ('NRC persediaan', nrc['C12'].value, n['persediaan_gl']),
    ('NRC harga perolehan aset', nrc['C19'].value, n['harga_perolehan_aset']),
    ('NRC akumulasi penyusutan', nrc['C20'].value, n['akum_penyusutan']),
    ('NRC total aktiva', nrc['C22'].value, n['total_aktiva']),
    ('NRC hutang usaha', nrc['C25'].value, n['hutang_usaha']),
    ('NRC hutang pajak', nrc['C26'].value, n['hutang_pajak']),
    ('NRC hutang lainnya (uang muka jual)', nrc['C27'].value, n['uang_muka_penjualan']),
    ('NRC total kewajiban & ekuitas', nrc['C36'].value, n['total_aktiva']),
    ('NRC selisih', nrc['C37'].value, 0),
]
gagal = 0
for nama, x, y in cocok:
    ok = x is not None and abs((x or 0) - y) < 1
    gagal += not ok
    print('%-4s %-38s template=%18s harapan=%18s' % ('OK' if ok else 'BEDA', nama, '{:,.0f}'.format(x) if isinstance(x, (int, float)) else x, '{:,.0f}'.format(y)))
print('\nCEK_KESEHATAN:')
cek = wb['CEK_KESEHATAN']
for r in range(6, cek.max_row + 1):
    if cek.cell(r, 2).value:
        print('  %-8s %s  (A=%s, B=%s)' % (cek.cell(r, 6).value, cek.cell(r, 2).value, cek.cell(r, 3).value, cek.cell(r, 4).value))
err = sum(1 for ws in wb for row in ws.iter_rows() for c in row if isinstance(c.value, str) and c.value.startswith('#') and c.value[1:4].isupper())
print('\nSel error (#REF!/#VALUE!/...):', err)
print('Hasil: %d dari %d angka cocok' % (len(cocok) - gagal, len(cocok)))
