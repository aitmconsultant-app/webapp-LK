# Tahap 1–2: Kerangka Baru + Pindahan Halaman — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ganti menu atas aplikasi dengan sidebar bertema TM Consultant dan susunan menu baru, memakai halaman yang sudah
ada, sehingga staf bisa menerima tampilan baru tanpa fitur yang hilang.

**Architecture:** Susunan menu per peran ditentukan di server (`menuUntuk_` di `src/Menu.js`, dites dengan node) dan ikut
dikirim saat masuk. `src/Index.html` ditulis ulang menjadi kerangka: sidebar, topbar HP, dan halaman yang dibuka dengan
**id**, bukan nomor urut. Satu halaman bisa berisi beberapa *panel* (fungsi `initX` lama) sebagai tab (Input) atau
bertumpuk (Laporan = Proses di atas Laporan). Tema dan logo jadi file bersama.

**Tech Stack:** Google Apps Script (HtmlService, `include_`), JavaScript ES5-gaya di halaman, tes `node` + `assert`,
`clasp push`.

**Spec:** `docs/superpowers/specs/2026-12-17-revisi-webapp-lk-design.md` · acuan visual `wireframe-revisi/hifi.html`

**Rencana terpisah (bukan di sini):** Tahap 3 Data Dasar & Master Barang (termasuk barang otomatis dari register),
Tahap 4 Penyesuaian Tax Plan, Tahap 5 upload rekening koran / import data dasar, Tahap 6 pembanding & tab laporan
tambahan, Tahap 7 Dashboard baru, Profil Saya, Lupa PIN, izin edit Master COA per Staff, riwayat PIC, upload massal COA.
Tiap tahap dibuat rencananya setelah tahap sebelumnya selesai.

## Global Constraints

- Nama fungsi server yang ada **tidak diubah**. Validasi dan cek hak akses tetap di server.
- Kode wireframe/prototipe tidak disalin; hanya warna, susunan, dan teks yang diacu.
- Warna: navy `#003C6B`, biru tengah `#004D85` (tombol utama), biru `#114FA2`, silver `#B2B5B8`, latar `#F2F5F8`,
  sidebar `#002B4E` dengan logo putih. Huruf IBM Plex Sans. Kuning = ada perubahan, merah = dobel/gagal, hijau = cocok.
- Menu Staff = menu Super Admin tanpa Kelola User; Master COA tampil sebagai "Daftar COA" untuk Staff.
- Menu Proses terpisah dihapus; Proses ada di halaman Laporan.
- `clasp push` hanya ke `/dev`. `/exec` diterbitkan pemilik setelah Task 6 lolos. Uji hanya dengan klien dummy.
- Tes: semua `node tests/*.test.js` lulus di akhir tiap task.

## Review Focus

1. **Staff masuk:** Kelola User tidak tampil dan `initKelolaUser` tidak dipanggil (kalau dipanggil, server menolak dan
   muncul pesan galat). → Task 1 tes, Task 3 cek manual.
2. **Pintasan Beranda** (tombol Input/Proses/Laporan per klien) harus membuka halaman yang benar dengan klien terpilih,
   termasuk "Proses" yang sekarang ada di Laporan. → Task 4.
3. **Opsi input Excel** di Input Transaksi harus pindah ke tab Import Excel dengan klien yang sama. → Task 4.
4. **Layar HP (375 px):** sidebar tersembunyi, ☰ membukanya, memilih menu menutupnya; tabel lebar bisa digeser. → Task 3.
5. **Halaman yang memakai `<section>` di dalamnya** (pernah membuat Kelola User kosong, commit 6342989): yang
   disembunyikan/ditampilkan hanya wadah halaman, bukan elemen di dalamnya. → Task 3.

---

## File Structure

| File | Tanggung jawab |
|---|---|
| `src/Menu.js` (baru) | `menuUntuk_(role)`: susunan menu per peran. Murni, dites. |
| `tests/menu.test.js` (baru) | Tes `menuUntuk_`. |
| `src/Keamanan.js` (ubah) | `sesiBaru_` dan `sesiSaya` ikut mengirim `menu`. |
| `src/Tema.html` (baru) | Gaya bersama: variabel warna, huruf, sidebar, kartu, tombol, tabel, pesan, tab. |
| `src/Logo.html` (baru) | Dua logo sebagai variabel CSS data-URI (`--logo`, `--logo-putih`). |
| `aset/logo-tm.png`, `aset/logo-tm-putih.png` (baru) | Sumber logo (tidak di-push clasp). |
| `src/Index.html` (tulis ulang bagian menu) | Kerangka: sidebar, topbar, `bukaHalaman(id)`, `bukaKlien(idPanel, idKlien)`. Form Masuk/Ganti PIN tetap. |
| `src/*Halaman.html`, `src/Klien.html`, `src/KelolaUser.html`, `src/InputTransaksi.html` (ubah kecil) | Warna keras → variabel tema; pemanggil `bukaKlien` pakai id panel. |

---

### Task 1: Susunan menu per peran di server

**Files:**
- Create: `src/Menu.js`, `tests/menu.test.js`
- Modify: `src/Keamanan.js` (`sesiBaru_`, `sesiSaya`)

**Interfaces:**
- Produces: `menuUntuk_(role: string) -> Array<Item | Grup>`
  - `Item = { id: string, label: string, ikon: string, panel: string[], tab?: string[] }`
  - `Grup = { grup: string, ikon: string, isi: Item[] }`
  - Id panel yang dipakai (= kunci di kerangka Task 3): `beranda`, `klien`, `input-transaksi`, `import-excel`,
    `proses`, `laporan`, `koreksi-fiskal`, `coa`, `kelola-user`.
  - Info masuk (`login`, `gantiPin`, `sesiSaya`) mendapat field `menu`.

- [ ] **Step 1: Tulis tes yang gagal** — `tests/menu.test.js`, gaya sama dengan `tests/beranda.test.js`:

```js
const assert = require('assert');
const { menuUntuk_ } = require('../src/Menu.js');
const ratakan = m => m.flatMap(x => x.isi || [x]);
const sa = ratakan(menuUntuk_('Super Admin')), st = ratakan(menuUntuk_('Staff'));
assert.deepStrictEqual(sa.map(i => i.id), ['beranda', 'klien', 'input', 'laporan', 'koreksi-fiskal', 'coa', 'kelola-user']);
assert.deepStrictEqual(st.map(i => i.id), ['beranda', 'klien', 'input', 'laporan', 'koreksi-fiskal', 'coa']);
assert.strictEqual(sa.find(i => i.id === 'coa').label, 'Master COA');
assert.strictEqual(st.find(i => i.id === 'coa').label, 'Daftar COA');
assert.deepStrictEqual(sa.find(i => i.id === 'laporan').panel, ['proses', 'laporan']);
const input = sa.find(i => i.id === 'input');
assert.deepStrictEqual(input.panel, ['input-transaksi', 'import-excel']);
assert.deepStrictEqual(input.tab, ['Input & Upload Dokumen', 'Import Excel']);
assert.deepStrictEqual(menuUntuk_('Super Admin').filter(x => x.grup).map(x => x.grup), ['Input', 'Penyesuaian', 'Pengaturan']);
assert.ok(!JSON.stringify(menuUntuk_('Staff')).includes('kelola-user'));
assert.ok(!JSON.stringify(menuUntuk_('Super Admin')).includes('"id":"proses"'));
console.log('menu.test.js OK');
```

- [ ] **Step 2: Jalankan, pastikan gagal** — `node tests/menu.test.js` → `Cannot find module '../src/Menu.js'`.
- [ ] **Step 3: Buat `menuUntuk_(role)` di `src/Menu.js`** — urutan: Dashboard (`beranda`), Klien, grup Input
  (`input`: label "Input Transaksi"), Laporan, grup Penyesuaian (`koreksi-fiskal`: "Koreksi Fiskal"), grup Pengaturan
  (`coa`, lalu `kelola-user` "Kelola User" hanya untuk `'Super Admin'`). Ikon: `dashboard`, `klien`, `input`, `laporan`,
  `penyesuaian`, `pengaturan`. Akhiri dengan `if (typeof module !== 'undefined') module.exports = { menuUntuk_ };`.
- [ ] **Step 4: Tambahkan `menu: menuUntuk_(u.role)`** ke objek yang dikembalikan `sesiBaru_` dan `sesiSaya`
  (`src/Keamanan.js:133`, `:139`).
- [ ] **Step 5: Jalankan semua tes** — `for f in tests/*.test.js; do node "$f" || exit 1; done` → semua `OK`.
- [ ] **Step 6: Commit** — `git add src/Menu.js tests/menu.test.js src/Keamanan.js && git commit -m "Menu per peran ditentukan server"`

### Task 2: Tema dan logo bersama

**Files:**
- Create: `aset/logo-tm.png`, `aset/logo-tm-putih.png`, `src/Logo.html`, `src/Tema.html`
- Modify: `src/Index.html` (tambah `include_('Logo')`, `include_('Tema')` paling atas, sebelum include halaman; tambah
  `<link>` Google Fonts IBM Plex Sans 400/500/600/700)
- Modify: semua `src/*.html` yang memuat `#1f3a5f` (lihat `grep -c 1f3a5f src/*.html`)

**Interfaces:**
- Produces (dipakai Task 3 dan halaman): variabel CSS `--navy --biru-tengah --biru --silver --latar --garis --tinta
  --redup --sidebar --logo --logo-putih`; kelas `.kartu`, `.tombol` (utama), `.tombol-2` (kedua), `.it-pesan.sukses`,
  `.it-pesan.gagal`, `.tab-bar` + `button[aria-selected="true"]`.

- [ ] **Step 1: Simpan logo** dari lampiran chat pemilik ke `aset/` (berwarna = `logo-tm.png`, putih = `logo-tm-putih.png`).
- [ ] **Step 2: Buat `src/Logo.html`** berisi satu `<style>:root{--logo:url(data:image/png;base64,…);--logo-putih:url(…)}</style>`,
  dibuat dengan `base64 -i aset/logo-tm.png` (jangan diketik tangan). Komentar satu baris: cara membuat ulang.
- [ ] **Step 3: Buat `src/Tema.html`** dengan warna dari Global Constraints. Nilai visual (radius, jarak, bayangan) ikuti
  `wireframe-revisi/hifi.html` blok "Tema TM Consultant".
- [ ] **Step 4: Ganti `#1f3a5f` dan `#2f5d8f`** di semua halaman dengan `var(--navy)` / `var(--biru-tengah)`.
  Cek: `grep -n "1f3a5f\|2f5d8f" src/*.html` → kosong.
- [ ] **Step 5: Jalankan semua tes** (perintah Task 1 Step 5) → semua `OK`.
- [ ] **Step 6: Commit** — `git commit -m "Tema dan logo TM Consultant"` (sebut file satu per satu di `git add`).

### Task 3: Kerangka sidebar dan pembuka halaman berdasarkan id

**Files:**
- Modify: `src/Index.html` — ganti `<nav id="menu">`, `mulai()`, `buka()`, `bukaKlien()`; form Masuk/Ganti PIN,
  `unduhFile`, `pasangInfo`, `simpanSesi`/`ambilSesi` tidak berubah.

**Interfaces:**
- Consumes: `info.menu` (Task 1), kelas tema (Task 2).
- Produces (global, dipakai halaman): `SESI`, `unduhFile(r)`, `pasangInfo(tombol, teks)` (tetap);
  `bukaHalaman(idItem)`; `bukaKlien(idPanel: string, idKlien: string)`.

- [ ] **Step 1: Struktur DOM.** `<aside id="sidebar">`: logo putih (`--logo-putih`), item dan grup dari `info.menu`
  (grup = `<details>`, item = `<button>` dengan `aria-current="page"` saat aktif), lalu kartu nama + role + Keluar
  (Keluar tetap tidak ada untuk pemilik, seperti sekarang). `<header id="topbar">` untuk lebar ≤ 760 px: ☰, judul.
  `<main id="konten">` berisi satu `<div class="halaman" data-item="…">` per item; di dalamnya satu
  `<div data-panel="…">` per panel; item dengan `tab` mendapat `.tab-bar` di atas panel.
- [ ] **Step 2: Peta init panel** — satu objek, kunci id panel:
  `beranda→initBeranda(el, bukaKlien)`, `klien→initKlien`, `input-transaksi→initInputTransaksi(el, bukaKlien)`,
  `import-excel→initImportExcel`, `proses→initProses`, `laporan→initLaporan`, `koreksi-fiskal→initKoreksi`,
  `coa→initMasterCoa(el, info.role === 'Super Admin')`, `kelola-user→initKelolaUser`. Hanya panel yang ada di
  `info.menu` yang di-init.
- [ ] **Step 3: `bukaHalaman(idItem)`** menyembunyikan/menampilkan **hanya** `.halaman` (Review Focus 5), menandai
  tombol sidebar, membuka `<details>` grupnya, menutup sidebar di HP. `bukaKlien(idPanel, idKlien)`: cari item yang
  memuat panel itu, buka, pilih tabnya bila bertab, lalu isi `select[id$="Klien"]` di panel itu seperti kode lama.
- [ ] **Step 4: Klien sama dalam satu halaman.** Bila `select[id$="Klien"]` di satu panel berubah, panel lain di halaman
  yang sama ikut memilih klien itu (hanya bila opsinya ada dan nilainya beda, supaya tidak berulang tanpa henti).
- [ ] **Step 5: `clasp push`, buka `/dev`, cek** sebagai pemilik dan sebagai satu akun Staff uji:
  - Sidebar sesuai urutan Task 1; Staff tanpa Kelola User, label "Daftar COA"; tidak ada pesan galat.
  - Laporan menampilkan Proses di atas Laporan; memilih klien di salah satunya ikut mengubah yang lain.
  - Lebar 375 px: ☰ membuka sidebar, memilih menu menutupnya, tabel laporan bisa digeser ke samping.
  - Kelola User → semua bagian di dalamnya tampil (Review Focus 5).
- [ ] **Step 6: Jalankan semua tes** → semua `OK`. **Commit** — `git commit -m "Kerangka sidebar, halaman dibuka dengan id"`.

### Task 4: Pintasan antarhalaman memakai id panel

**Files:**
- Modify: `src/BerandaHalaman.html:53-56` — pasangan tombol jadi `[['Input','input-transaksi'],['Proses','proses'],['Laporan','laporan']]`;
  perbarui komentar baris 16.
- Modify: `src/InputTransaksi.html:142` — `bukaHalaman('Import Excel', …)` → `bukaHalaman('import-excel', …)`
  (parameter ini adalah `bukaKlien` dari kerangka).

**Interfaces:**
- Consumes: `bukaKlien(idPanel, idKlien)` (Task 3).

- [ ] **Step 1: Ubah dua pemanggil di atas.** Cek: `grep -n "'Import Excel'\|'Input Transaksi'\|'Proses'" src/BerandaHalaman.html src/InputTransaksi.html`
  → tidak ada lagi sebagai argumen `bukaKlien`/`bukaHalaman`.
- [ ] **Step 2: `clasp push`, cek di `/dev`** dengan klien dummy:
  - Dashboard → tombol Input/Proses/Laporan tiap klien membuka Input (tab pertama), Laporan, Laporan, klien terpilih.
  - Input Transaksi → Opsi input "Excel" pindah ke tab Import Excel dengan klien yang sama.
- [ ] **Step 3: Jalankan semua tes → `OK`. Commit** — `git commit -m "Pintasan antarhalaman memakai id panel"`.

### Task 5: Rapikan judul dan teks halaman lama

**Files:**
- Modify: `src/ProsesHalaman.html` (judul `Proses Bulanan` → `1. Pilih & proses`), `src/LaporanHalaman.html`
  (`Laporan Keuangan` → `2. Tampilkan Laporan`), lalu halaman lain hanya bila judulnya bentrok dengan judul halaman
  dari kerangka.

**Interfaces:** tidak ada yang baru.

- [ ] **Step 1: Kerangka menampilkan `<h1>` = label item**; halaman yang memakai `<h2>` dengan nama yang sama
  menghapus `<h2>`-nya supaya judul tidak dobel. Daftar: `grep -n "<h2>" src/*.html`.
- [ ] **Step 2: Kalimat panjang info Proses** (`ProsesHalaman.html:22-28`) dipindah ke ikon (i) memakai
  `pasangInfo`, seperti `InputTransaksi.html:139`. Isi kalimat tidak diubah.
- [ ] **Step 3: `clasp push`, cek di `/dev`** tiap halaman sekali: judul tidak dobel, ikon (i) Proses bisa dibuka/ditutup.
- [ ] **Step 4: Jalankan semua tes → `OK`. Commit** — `git commit -m "Judul halaman mengikuti kerangka"`.

### Task 6: Uji terima dan serah ke pemilik

**Files:** tidak ada perubahan kode (perbaikan dari uji ini kembali ke task yang memilikinya).

- [ ] **Step 1: Jalankan semua tes** → semua `OK`.
- [ ] **Step 2: Uji lengkap di `/dev`** dengan klien dummy, sebagai pemilik dan Staff, di laptop dan lebar HP:
  masuk/ganti PIN pertama, Klien (buat/edit), Input manual + upload foto, Import Excel, Proses satu bulan,
  Laporan tampil + export Excel/PDF, Koreksi Fiskal simulasi, Daftar/Master COA, Kelola User (pemilik saja), Keluar (Staff).
  Catat yang gagal sebagai perbaikan di task terkait.
- [ ] **Step 3: Serahkan ke pemilik** daftar uji di atas beserta hasilnya. Pemilik yang menerbitkan versi baru di
  Deploy → Manage deployments; versi lama bisa dipilih lagi dari menu yang sama bila ada masalah.
