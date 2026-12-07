"""Tahap 1.10 - Dataset uji 1 tahun PT Dummy Dagang (2026).

Keluaran (semua dibuat ulang setiap dijalankan, seed tetap):
  ../src/DataUjiData.js     data mentah untuk isiDataUji() di Apps Script (input seperti dari WebApp, tanpa jurnal AUTO)
  hasil_harapan.json        angka harapan dari perhitungan independen di Python (oracle)
  Dagang_TAHUNAN_TEST.xlsx  template + data + jurnal AUTO hasil simulasi, untuk dihitung ulang LibreOffice

Jalankan: python3 buat_dataset_dagang.py   (lalu: python3 cek_dataset_dagang.py)
"""
import calendar, datetime as dt, json, os, random, shutil
import openpyxl

TAHUN = 2026
KLIEN = 'PT Dummy Dagang'
HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(HERE, '..', 'template', 'Modul_Dagang.xlsx')
rnd = random.Random(20261)

def eom(m): return dt.date(TAHUN, m, calendar.monthrange(TAHUN, m)[1])
def d(m, h): return dt.date(TAHUN, m, h)
def iso(x): return x.isoformat() if x else ''

# ------------------------------------------------------------------ data induk & saldo awal
AKUN_BARU = [  # kode, nama, kategori, sub_kelompok, normal, keterangan
    ('1160', 'UANG MUKA PEMBELIAN', 'Aset Lancar', 'Piutang Lainnya', 'D', 'DP ke supplier (dataset uji)'),
    ('3345', 'UANG MUKA PENJUALAN', 'Kewajiban Lancar', 'Hutang Lainnya', 'K', 'DP dari customer (dataset uji)'),
]
BARANG = [  # kode, nama, satuan, qty_awal, harga_awal, harga_jual
    ('BRG-001', 'Beras Premium 5 kg', 'Sak', 200, 60_000, 85_000),
    ('BRG-002', 'Minyak Goreng 2 L', 'Pouch', 300, 32_000, 44_000),
    ('BRG-003', 'Gula Pasir 1 kg', 'Kg', 400, 14_000, 19_500),
    ('BRG-004', 'Tepung Terigu 1 kg', 'Kg', 300, 10_000, 14_500),
    ('BRG-005', 'Kopi Bubuk Impor 200 g', 'Bungkus', 0, 0, 45_000),
]
HARGA_BELI = {'BRG-001': 61_000, 'BRG-002': 32_500, 'BRG-003': 14_200, 'BRG-004': 10_100, 'BRG-005': 27_000}
NILAI_STOK_AWAL = sum(q * h for _, _, _, q, h, _ in BARANG)
SALDO_AWAL = {'1101': 15_000_000, '1111': 400_000_000, '1130': 30_000_000, '1151': NILAI_STOK_AWAL,
              '2240': 24_000_000, '2241': 6_000_000, '3331': 20_000_000, '4401': 200_000_000}
SALDO_AWAL['4410'] = sum(SALDO_AWAL[k] for k in ('1101', '1111', '1130', '1151', '2240')) - sum(SALDO_AWAL[k] for k in ('2241', '3331', '4401'))
ASET = [  # kelompok, kode aset, akum, beban, nama, tgl, tarif, harga, akum awal
    ('Inventaris Kantor', '2240', '2241', '7793', 'Komputer & meja kantor', d(1, 1).replace(year=TAHUN - 1), 0.25, 24_000_000, 6_000_000),
    ('Kendaraan', '2230', '2231', '7792', 'Mobil box pengiriman', d(4, 30), 0.125, 180_000_000, 0),   # dibeli tanggal terakhir bulan
    ('Inventaris Kantor', '2240', '2241', '7793', 'Laptop admin', d(9, 30), 0.25, 15_000_000, 0),
]
SUPPLIER = ['CV Sumber Beras', 'PT Minyak Nusantara', 'UD Gula Manis', 'PT Tepung Jaya']
CUSTOMER = ['Toko Berkah', 'Warung Bu Sri', 'Toko Makmur', 'Minimarket Sejahtera']
BUMN = 'PT Retail BUMN (Pemungut PPh 22)'

# ------------------------------------------------------------------ pembentukan transaksi
bukti = []   # dict: sheet, no, tgl, status, pihak, (uraian, baris=[(akun,D,K)]) atau (cara, item=[(kode,qty,harga,ppn,pph22)], faktur, bukpot)
nomor = {}
def no(awalan):
    nomor[awalan] = nomor.get(awalan, 0) + 1
    return '%s-%s-%03d' % (awalan, TAHUN, nomor[awalan])
def jurnal(sheet, tgl, uraian, baris, pihak='', status='Aktif', nobukti=None, kasus=''):
    assert sum(x[1] for x in baris) == sum(x[2] for x in baris), uraian
    b = dict(sheet=sheet, no=nobukti or no({'KAS': 'KK', 'BANK': 'BK', 'JM': 'JM'}[sheet]), tgl=tgl, uraian=uraian,
             baris=baris, pihak=pihak, status=status, kasus=kasus)
    bukti.append(b); return b
def register(sheet, tgl, pihak, cara, item, status='Aktif', nobukti=None, bukpot='', kasus=''):
    b = dict(sheet=sheet, no=nobukti or no('PB' if sheet == 'REGISTER_BELI' else 'INV'), tgl=tgl, pihak=pihak, cara=cara,
             item=item, status=status, kasus=kasus, faktur='', bukpot=bukpot)
    if sheet == 'REGISTER_JUAL' and any(i[3] for i in item): b['faktur'] = '010.000-26.%08d' % (len(bukti) + 1)
    bukti.append(b); return b
def nilai(item): return sum(round(q * h) for _, q, h, _, _ in item), sum(i[3] for i in item), sum(i[4] for i in item)
def ppn(x): return round(x * 0.11)

qty = {k: q for k, _, _, q, _, _ in BARANG}
terbuka_piutang, terbuka_hutang = [], []   # (bukti, sisa)
for m in range(1, 13):
    # --- pembelian: 2 per bulan, multi-baris, Bank / Kredit bergantian; kopi impor (PPh 22 impor 2,5%) tiap kuartal
    for i in range(2):
        kode = ['BRG-001', 'BRG-002', 'BRG-003', 'BRG-004']
        item = []
        for k in rnd.sample(kode, 2):
            q = rnd.choice([300, 400, 500])
            h = HARGA_BELI[k] + rnd.choice([0, 200, 500]); item.append((k, q, h, ppn(q * h), 0))
        cara = 'Kredit' if (m + i) % 2 else 'Bank'
        b = register('REGISTER_BELI', d(m, 3 + i * 12), SUPPLIER[(m + i) % 4], cara, item)
        if cara == 'Kredit': terbuka_hutang.append([b, sum(nilai(item)[:2])])
    if m % 3 == 1:
        q, h = 120, HARGA_BELI['BRG-005']
        register('REGISTER_BELI', d(m, 6), 'Bea Cukai - impor kopi', 'Bank', [('BRG-005', q, h, ppn(q * h), round(q * h * 0.025))],
                 kasus='PPh 22 impor atas pembelian')
    for b in bukti:
        if b['sheet'] == 'REGISTER_BELI' and b['tgl'].month == m and b['status'] == 'Aktif':
            for k, q, *_ in b['item']: qty[k] += q
    # --- penjualan: 4 per bulan; stok dijaga tidak minus; yang terakhir tanggal akhir bulan
    for i in range(4):
        item = []
        for k in rnd.sample([x[0] for x in BARANG if qty[x[0]] > 150], 2):
            q = min(qty[k] - 80, rnd.choice([150, 200, 250]))
            h = next(x[5] for x in BARANG if x[0] == k); qty[k] -= q
            item.append((k, q, h, ppn(q * h), 0))
        bumn = (i == 1 and m % 2 == 0)
        if bumn: item = [(k, q, h, p, round(q * h * 0.015)) for k, q, h, p, _ in item]
        cara = 'Kredit' if bumn or i == 2 else ('Kas' if i == 0 and m % 2 else 'Bank')
        tgl = eom(m) if i == 3 else d(m, 5 + i * 7)
        b = register('REGISTER_JUAL', tgl, BUMN if bumn else CUSTOMER[(m + i) % 4], cara, item,
                     bukpot=('BP22-%02d' % m) if bumn else '', kasus='PPh 22 dipungut pembeli (BUMN)' if bumn else
                     ('Penjualan tanggal terakhir bulan' if i == 3 else ''))
        if cara == 'Kredit':
            dpp, p, pph = nilai(item); terbuka_piutang.append([b, dpp + p - pph])
    # --- pelunasan piutang & hutang bulan lalu (via BANK); saldo awal dilunasi Januari
    if m == 1:
        jurnal('BANK', d(1, 15), 'Pelunasan piutang saldo awal', [('1111', 30_000_000, 0), ('1130', 0, 30_000_000)], 'Toko Berkah')
        jurnal('BANK', d(1, 20), 'Pelunasan hutang saldo awal', [('3331', 20_000_000, 0), ('1111', 0, 20_000_000)], 'CV Sumber Beras')
    for x in [x for x in terbuka_piutang if x[0]['tgl'].month == m - 1 and x[1] > 0]:
        jurnal('BANK', d(m, 18), 'Pelunasan ' + x[0]['no'], [('1111', x[1], 0), ('1130', 0, x[1])], x[0]['pihak']); x[1] = 0
    for x in [x for x in terbuka_hutang if x[0]['tgl'].month == m - 1 and x[1] > 0]:
        jurnal('BANK', d(m, 22), 'Bayar hutang ' + x[0]['no'], [('3331', x[1], 0), ('1111', 0, x[1])], x[0]['pihak']); x[1] = 0
    # --- biaya rutin
    jurnal('KAS', eom(m), 'Gaji staff ' + calendar.month_name[m], [('7701', 8_000_000, 0), ('1101', 0, 8_000_000)])
    jurnal('BANK', d(m, 10), 'Listrik & internet', [('7731', 1_150_000 + m * 10_000, 0), ('7733', 450_000, 0), ('1111', 0, 1_600_000 + m * 10_000)], 'PLN / ISP')
    jurnal('KAS', d(m, 14), 'BBM & parkir pengiriman', [('6611', 600_000, 0), ('6612', 150_000, 0), ('1101', 0, 750_000)])
    jurnal('BANK', eom(m), 'Jasa giro & administrasi bank', [('1111', 85_000, 0), ('7761', 25_000, 0), ('8801', 0, 85_000), ('1111', 0, 25_000)])
    if m in (1, 7):  # setor kas dari bank lewat ayat silang (2 bukti)
        jurnal('BANK', d(m, 2), 'Tarik tunai untuk kas kecil', [('1109', 10_000_000, 0), ('1111', 0, 10_000_000)], kasus='Ayat silang')
        jurnal('KAS', d(m, 2), 'Terima tarik tunai dari bank', [('1101', 10_000_000, 0), ('1109', 0, 10_000_000)], kasus='Ayat silang')

# ------------------------------------------------------------------ kasus sulit
def cari(no_): return next(b for b in bukti if b['no'] == no_)
# Retur penjualan (barang rusak, tidak kembali ke stok): kurangi penjualan, PPN keluaran, piutang
inv = next(x for x in terbuka_piutang if x[0]['tgl'].month == 3 and x[0]['item'][0][4] == 0)
k0, q0, h0, *_ = inv[0]['item'][0]; rq = 10; rdpp = rq * h0
jurnal('JM', d(3, 31), 'Retur penjualan %s: %d %s rusak (dimusnahkan)' % (inv[0]['no'], rq, k0),
       [('5502', rdpp, 0), ('3394', ppn(rdpp), 0), ('1130', 0, rdpp + ppn(rdpp))], inv[0]['pihak'], kasus='Retur penjualan')
for b in bukti:  # pelunasan April atas invoice itu dikurangi retur
    if b['sheet'] == 'BANK' and b['uraian'] == 'Pelunasan ' + inv[0]['no']:
        b['baris'] = [(a, (x - rdpp - ppn(rdpp)) if x else 0, (y - rdpp - ppn(rdpp)) if y else 0) for a, x, y in b['baris']]
# Retur pembelian (barang dikembalikan ke supplier) - dicatat lewat JM: register tidak menerima qty negatif
pb = next(x for x in terbuka_hutang if x[0]['tgl'].month == 6)
k1, q1, h1, *_ = pb[0]['item'][0]; rq1 = 20; rb = rq1 * h1
jurnal('JM', d(6, 28), 'Retur pembelian %s: %d %s dikembalikan' % (pb[0]['no'], rq1, k1),
       [('3331', rb + ppn(rb), 0), ('1151', 0, rb), ('1152', 0, ppn(rb))], pb[0]['pihak'], kasus='Retur pembelian')
for b in bukti:
    if b['sheet'] == 'BANK' and b['uraian'] == 'Bayar hutang ' + pb[0]['no']:
        b['baris'] = [(a, (x - rb - ppn(rb)) if x else 0, (y - rb - ppn(rb)) if y else 0) for a, x, y in b['baris']]
# Uang muka penjualan: DP 10 April, invoice 30 April (Kredit), DP dikompensasi, sisa lunas 15 Mei
item = [('BRG-001', 50, 85_000, ppn(50 * 85_000), 0)]; tot = sum(nilai(item)[:2]); dp = 2_000_000
jurnal('BANK', d(4, 10), 'Uang muka pesanan Toko Grosir Abadi', [('1111', dp, 0), ('3345', 0, dp)], 'Toko Grosir Abadi', kasus='Uang muka penjualan')
inv2 = register('REGISTER_JUAL', d(4, 30), 'Toko Grosir Abadi', 'Kredit', item, kasus='Uang muka penjualan')
jurnal('JM', d(4, 30), 'Kompensasi uang muka ' + inv2['no'], [('3345', dp, 0), ('1130', 0, dp)], 'Toko Grosir Abadi', kasus='Uang muka penjualan')
jurnal('BANK', d(5, 15), 'Pelunasan ' + inv2['no'] + ' setelah uang muka', [('1111', tot - dp, 0), ('1130', 0, tot - dp)], 'Toko Grosir Abadi', kasus='Uang muka penjualan')
# Uang muka pembelian: DP 5 Juli, barang datang 31 Juli (Kredit), DP dikompensasi, sisa dibayar 20 Agustus
item = [('BRG-003', 300, 14_300, ppn(300 * 14_300), 0)]; tot = sum(nilai(item)[:2]); dp = 1_500_000
jurnal('BANK', d(7, 5), 'Uang muka pembelian gula', [('1160', dp, 0), ('1111', 0, dp)], 'UD Gula Manis', kasus='Uang muka pembelian')
pb2 = register('REGISTER_BELI', d(7, 31), 'UD Gula Manis', 'Kredit', item, kasus='Uang muka pembelian')
jurnal('JM', d(7, 31), 'Kompensasi uang muka ' + pb2['no'], [('3331', dp, 0), ('1160', 0, dp)], 'UD Gula Manis', kasus='Uang muka pembelian')
jurnal('BANK', d(8, 20), 'Pelunasan ' + pb2['no'] + ' setelah uang muka', [('3331', tot - dp, 0), ('1111', 0, tot - dp)], 'UD Gula Manis', kasus='Uang muka pembelian')
# Pembelian aset tetap
jurnal('BANK', d(4, 30), 'Beli mobil box pengiriman + PPN', [('2230', 180_000_000, 0), ('1152', 19_800_000, 0), ('1111', 0, 199_800_000)], 'PT Dealer Mobil', kasus='Pembelian aset (tanggal terakhir bulan)')
jurnal('BANK', d(9, 30), 'Beli laptop admin + PPN', [('2240', 15_000_000, 0), ('1152', 1_650_000, 0), ('1111', 0, 16_650_000)], 'Toko Komputer', kasus='Pembelian aset (tanggal terakhir bulan)')
# Transaksi dibatalkan: jurnal kas salah input, invoice batal, dan dua edit (versi lama Batal + versi baru nomor sama)
jurnal('KAS', d(2, 11), 'Beli ATK (SALAH INPUT - dibatalkan)', [('7721', 9_999_000, 0), ('1101', 0, 9_999_000)], status='Batal', kasus='Dibatalkan')
register('REGISTER_JUAL', d(6, 20), 'Toko Makmur', 'Kredit', [('BRG-002', 500, 40_000, ppn(500 * 40_000), 0)], status='Batal', kasus='Dibatalkan (invoice batal)')
lama = jurnal('BANK', d(8, 12), 'Bayar sewa gudang Agustus', [('7729', 3_500_000, 0), ('1111', 0, 3_500_000)], 'Pemilik Gudang', status='Batal', kasus='Edit: versi lama')
jurnal('BANK', d(8, 12), 'Bayar sewa gudang Agustus', [('7729', 3_000_000, 0), ('1111', 0, 3_000_000)], 'Pemilik Gudang', nobukti=lama['no'], kasus='Edit: versi baru')
lama = register('REGISTER_BELI', d(10, 8), 'PT Tepung Jaya', 'Bank', [('BRG-004', 3000, 10_100, ppn(3000 * 10_100), 0)], status='Batal', kasus='Edit: versi lama (qty salah)')
register('REGISTER_BELI', d(10, 8), 'PT Tepung Jaya', 'Bank', [('BRG-004', 300, 10_100, ppn(300 * 10_100), 0)], nobukti=lama['no'], kasus='Edit: versi baru')
# Akhir tahun: taksiran PPh badan diisi setelah laba diketahui (lihat bawah)

# ------------------------------------------------------------------ oracle: simulasi Proses Bulan & Penyesuaian (independen dari Proses.js)
def aktif(b): return b['status'] == 'Aktif'
def stok_tahun():
    """Rata-rata tertimbang per bulan seperti spesifikasi Tahap 1.7. Hasil: per bulan list baris stok & jurnal."""
    awal = {k: (q, q * h) for k, _, _, q, h, _ in BARANG if q}
    hasil = {}
    for m in range(1, 13):
        s = {k: dict(qa=v[0], na=v[1], qm=0, nm=0, qk=0) for k, v in awal.items()}
        for b in bukti:
            if not aktif(b) or b['tgl'].month != m or not b['sheet'].startswith('REGISTER'): continue
            for k, q, h, *_ in b['item']:
                x = s.setdefault(k, dict(qa=0, na=0, qm=0, nm=0, qk=0))
                if b['sheet'] == 'REGISTER_BELI': x['qm'] += q; x['nm'] += round(q * h)
                else: x['qk'] += q
        baris = []
        for k in sorted(s):
            x = s[k]; qada = x['qa'] + x['qm']; nada = x['na'] + x['nm']; x['qakhir'] = qada - x['qk']
            assert x['qakhir'] >= 0, (m, k)
            x['hpp'] = nada if x['qakhir'] == 0 else round(x['qk'] * nada / qada)
            x['nakhir'] = nada - x['hpp']; baris.append((k, x))
        hasil[m] = baris
        awal = {k: (x['qakhir'], x['nakhir']) for k, x in baris if x['qakhir'] or x['nakhir']}
    return hasil
STOK = stok_tahun()

def jurnal_auto(m):
    """Baris (akun, uraian, D, K) seperti jurnalProses_ + jurnalPenyesuaian_ (diringkas per akun/uraian)."""
    bln = '%s %d' % (['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][m - 1], TAHUN)
    proses, peny = {}, {}
    def t(o, akun, sisi, ur, v):
        if v: o[(akun, sisi, ur)] = o.get((akun, sisi, ur), 0) + v
    bayar = lambda cara, kredit: {'Kas': '1101', 'Bank': '1111'}.get(cara, kredit)
    for b in bukti:
        if not aktif(b) or b['tgl'].month != m or not b['sheet'].startswith('REGISTER'): continue
        dpp, p, pph = nilai(b['item'])
        if b['sheet'] == 'REGISTER_BELI':
            t(proses, '1151', 'D', 'Pembelian ' + bln, dpp); t(proses, '1152', 'D', 'PPN masukan pembelian ' + bln, p)
            t(proses, '1147', 'D', 'PPh 22 pembelian ' + bln, pph)
            t(proses, bayar(b['cara'], '3331'), 'K', 'Pembelian %s (%s)' % (bln, b['cara']), dpp + p + pph)
        else:
            t(proses, bayar(b['cara'], '1130'), 'D', 'Penjualan %s (%s)' % (bln, b['cara']), dpp + p - pph)
            t(proses, '1147', 'D', 'PPh 22 dipungut atas penjualan ' + bln, pph)
            t(proses, '5501', 'K', 'Penjualan ' + bln, dpp); t(proses, '3394', 'K', 'PPN keluaran penjualan ' + bln, p)
    hpp = sum(x['hpp'] for _, x in STOK[m])
    t(proses, '5511', 'D', 'HPP %s (rata-rata tertimbang)' % bln, hpp); t(proses, '1151', 'K', 'HPP %s (rata-rata tertimbang)' % bln, hpp)
    for _, _, akum, beban, _, tgl, tarif, harga, akum_awal in ASET:
        if tgl.year > TAHUN: continue
        mulai = tgl.month if tgl.year == TAHUN else 1; per = round(harga * tarif / 12); nb = harga - akum_awal
        sd = lambda k: min(nb, per * max(0, k - mulai + 1)); v = sd(m) - sd(m - 1)
        t(peny, beban, 'D', 'Penyusutan aset tetap ' + bln, v); t(peny, akum, 'K', 'Penyusutan aset tetap ' + bln, v)
    ubah = lambda o: [(a, u, v if s == 'D' else 0, v if s == 'K' else 0) for (a, s, u), v in o.items()]
    return ubah(proses), ubah(peny)

def saldo(sampai_bulan=12):
    gl = {k: (v if k[0] in '12' and k != '2241' and k != '2231' else -v) for k, v in SALDO_AWAL.items()}  # D positif
    for b in bukti:
        if aktif(b) and 'baris' in b and b['tgl'].month <= sampai_bulan:
            for a, x, y in b['baris']: gl[a] = gl.get(a, 0) + x - y
    for m in range(1, sampai_bulan + 1):
        for rows in jurnal_auto(m):
            for a, _, x, y in rows: gl[a] = gl.get(a, 0) + x - y
    return gl

# PPN masa: tiap akhir bulan m (Feb-Des) kompensasi PPN masa m-1 di JM dan setor kurang bayar via BANK; lebih bayar dikompensasi ke masa berikut
for m in range(2, 13):
    gl = saldo(m - 1); keluaran, masukan = -gl.get('3394', 0), gl.get('1152', 0)
    komp = min(keluaran, masukan)
    if komp > 0:
        b = jurnal('JM', eom(m), 'Kompensasi PPN masa %02d' % (m - 1), [('3394', komp, 0), ('1152', 0, komp)], kasus='PPN masa')
    if keluaran - komp > 0:
        b = jurnal('BANK', eom(m) - dt.timedelta(days=3), 'Setor PPN kurang bayar masa %02d' % (m - 1),
                   [('3394', keluaran - komp, 0), ('1111', 0, keluaran - komp)], 'Kas Negara', kasus='PPN masa')

def laba(gl):
    pendapatan = -(gl.get('5501', 0) + gl.get('5502', 0)); hpp = gl.get('5511', 0)
    beban = sum(v for k, v in gl.items() if k[:1] in '67'); lain = -sum(v for k, v in gl.items() if k[:2] == '88')
    return pendapatan, hpp, beban, lain, pendapatan - hpp - beban + lain
gl = saldo(); lsp = laba(gl)[4]
pph_badan = round(lsp * 0.11)  # tarif PROFIL!B18 (11%, fasilitas 31E disederhanakan)
jurnal('JM', eom(12), 'Taksiran PPh badan %d' % TAHUN, [('4414', pph_badan, 0), ('3392', 0, pph_badan)], kasus='Tanggal terakhir tahun')

# ------------------------------------------------------------------ rangkuman & harapan
gl = saldo(); pend, hpp, beban, lain, lsp = laba(gl)
kasbank = gl['1101'] + gl['1111']
aktiva = sum(v for k, v in gl.items() if k[0] in '12')
assert sum(gl.values()) == 0, 'GL tidak seimbang'
# kas & bank tidak boleh minus di akhir bulan mana pun (register Kas/Bank ikut dihitung)
for m in range(1, 13):
    g = saldo(m); assert g['1101'] > 0 and g['1111'] > 0, (m, g['1101'], g['1111'])
stok_akhir = sum(x['nakhir'] for _, x in STOK[12])
harapan = {
    'jumlah_bukti': len(bukti), 'bukti_aktif': sum(aktif(b) for b in bukti), 'bukti_batal': sum(not aktif(b) for b in bukti),
    'per_tab': {s: sum(b['sheet'] == s for b in bukti) for s in ('KAS', 'BANK', 'JM', 'REGISTER_BELI', 'REGISTER_JUAL')},
    'LR': {'penjualan_bersih': pend, 'hpp': hpp, 'laba_kotor': pend - hpp, 'beban_usaha': beban, 'laba_usaha': pend - hpp - beban,
           'lain_lain': lain, 'laba_sebelum_pajak': lsp, 'pph_badan': pph_badan, 'laba_bersih': lsp - pph_badan},
    'NERACA': {'kas_bank': kasbank, 'kas': gl['1101'], 'bank': gl['1111'], 'ayat_silang': gl.get('1109', 0), 'piutang_usaha': gl.get('1130', 0),
               'uang_muka_pembelian': gl.get('1160', 0), 'pajak_dibayar_dimuka': gl.get('1147', 0) + gl.get('1152', 0),
               'persediaan_gl': gl['1151'], 'persediaan_mutasi_stok': stok_akhir,
               'harga_perolehan_aset': gl['2230'] + gl['2240'], 'akum_penyusutan': gl['2231'] + gl['2241'],
               'hutang_usaha': -gl.get('3331', 0), 'hutang_pajak': -(gl.get('3394', 0) + gl.get('3392', 0)),
               'uang_muka_penjualan': -gl.get('3345', 0), 'total_aktiva': aktiva},
    'penyusutan_setahun': gl.get('7792', 0) + gl.get('7793', 0),
    'stok_akhir': {k: [x['qakhir'], x['nakhir']] for k, x in STOK[12]},
    'saldo_gl': dict(sorted(gl.items())),
    'kasus': sorted({b['kasus'] for b in bukti if b['kasus']}),
}
json.dump(harapan, open(os.path.join(HERE, 'hasil_harapan.json'), 'w'), indent=1, ensure_ascii=False)

# ------------------------------------------------------------------ baris sheet (layout sama dengan bangunBaris_ di Transaksi.js)
def baris_sheet(b, n):
    rows = []
    for i, x in enumerate(b.get('baris') or b['item']):
        idtx = 'UJI-%04d-%d' % (n, i + 1)
        if b['sheet'] == 'REGISTER_BELI':
            k, q, h, p, pph = x
            rows.append([idtx, iso(b['tgl']), b['no'], b['pihak'], k, None, None, q, h, None, p, pph, None, b['cara'], b['status'], 'UJI', ''])
        elif b['sheet'] == 'REGISTER_JUAL':
            k, q, h, p, pph = x
            rows.append([idtx, iso(b['tgl']), b['no'], b['faktur'], b['pihak'], k, None, None, q, h, None, p, pph, None,
                         b['bukpot'], iso(b['tgl']) if b['bukpot'] else '', b['cara'], b['status'], 'UJI', ''])
        else:
            a, dbt, krd = x
            rows.append([idtx, iso(b['tgl']), b['no'], a, None, b['uraian'], dbt or '', krd or '', b['status'], 'UJI', '', b['kasus'], b['pihak']])
    return rows
urut = sorted(range(len(bukti)), key=lambda i: (bukti[i]['tgl'], i))
tab = {s: [] for s in ('KAS', 'BANK', 'JM', 'REGISTER_BELI', 'REGISTER_JUAL')}
for n, i in enumerate(urut, 1): tab[bukti[i]['sheet']] += baris_sheet(bukti[i], n)
data_js = {
    'klien': KLIEN, 'tahun': TAHUN,
    'akunBaru': [list(a) for a in AKUN_BARU], 'saldoAwal': SALDO_AWAL,
    'barang': [[k, n, s, q, h, j] for k, n, s, q, h, j in BARANG],
    'aset': [[i + 1, a[0], a[1], a[2], a[3], a[4], iso(a[5]), a[6], a[7], a[8]] for i, a in enumerate(ASET)],
    'tab': tab,
}
with open(os.path.join(HERE, '..', 'src', 'DataUjiData.js'), 'w') as f:
    f.write('// DIBUAT OTOMATIS oleh uji-tahunan/buat_dataset_dagang.py - jangan diedit manual.\nvar DATA_UJI = ')
    json.dump(data_js, f, ensure_ascii=False, separators=(',', ':')); f.write(';\n')

# ------------------------------------------------------------------ xlsx: template + data + jurnal AUTO simulasi (pengganti klik Proses di WebApp)
out = os.path.join(HERE, 'Dagang_TAHUNAN_TEST.xlsx'); shutil.copy(TEMPLATE, out)
wb = openpyxl.load_workbook(out)
wb['PROFIL']['B2'] = 'UJI-TAHUNAN'; wb['PROFIL']['B3'] = KLIEN
coa = wb['COA']; ada = {}
for r in coa.iter_rows(min_row=2):
    if r[0].value: ada[str(r[0].value)] = r
for a in AKUN_BARU:
    rr = coa.max_row + 1
    for c, v in enumerate([a[0], a[1], a[2], a[3], a[4], 0, 0, 'Aktif', a[5]], 1): coa.cell(rr, c, v)
    ada[a[0]] = [coa.cell(rr, c) for c in range(1, 10)]
for k, v in SALDO_AWAL.items(): ada[k][5].value = v
for i, (k, n, s, q, h, j) in enumerate(BARANG, 2):
    for c, v in zip((1, 2, 3, 4, 5, 7, 8), (k, n, s, q, h, j, 'Aktif')): wb['MASTER_BARANG'].cell(i, c, v)
for i, a in enumerate(data_js['aset'], 2):
    for c, v in enumerate(a, 1): wb['ASET_TETAP'].cell(i, c, dt.date.fromisoformat(v) if c == 7 else v)
    wb['ASET_TETAP'].cell(i, 7).number_format = 'yyyy-mm-dd'
def tulis(ws, r0, rows, kol_tgl):
    for r, row in enumerate(rows, r0):
        for c, v in enumerate(row, 1):
            if v is None: continue
            if c - 1 in kol_tgl and v: v = dt.date.fromisoformat(v)
            ws.cell(r, c, v)
            if c - 1 in kol_tgl: ws.cell(r, c).number_format = 'yyyy-mm-dd'
    return r0 + len(rows)
for s, rows in tab.items(): tulis(wb[s], 2, rows, (1, 15) if s == 'REGISTER_JUAL' else (1,))
r = len(tab['JM']) + 2
for m in range(1, 13):
    for jenis, rows in zip(('PROSES', 'PENYESUAIAN'), jurnal_auto(m)):
        nb = 'AUTO-%s-%d-%02d' % ('PROSES' if jenis == 'PROSES' else 'ADJ', TAHUN, m)
        r = tulis(wb['JM'], r, [['AUTO-%d%02d-%s-%d' % (TAHUN, m, jenis, i + 1), iso(eom(m)), nb, a, None, u, x or '', y or '', 'Aktif', jenis, '', '', '']
                                for i, (a, u, x, y) in enumerate(rows)], (1,))
ws = wb['MUTASI_STOK']; r = 2
for m in range(1, 13):
    for k, x in STOK[m]:
        for c, v in enumerate([m, k, None, None, x['qa'], x['na'], x['qm'], x['nm'], x['qk'], x['hpp'], x['qakhir'], x['nakhir'],
                               round(x['nakhir'] / x['qakhir'], 2) if x['qakhir'] else 0, 'Diproses'], 1):
            if v is not None: ws.cell(r, c, v)
        r += 1
wb.save(out)
print(json.dumps({k: harapan[k] for k in ('jumlah_bukti', 'bukti_aktif', 'bukti_batal', 'per_tab', 'LR')}, indent=1))
print('baris per tab:', {s: len(v) for s, v in tab.items()})
