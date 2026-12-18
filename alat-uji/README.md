# Pratinjau lokal (tanpa Google)

Membuat satu file HTML berisi seluruh aplikasi dengan `google.script.run` tiruan (jawaban di `pratinjau.js`, bisa ditimpa `jawab.json`).

```bash
node alat-uji/buatRk.js "$PWD"          # opsional: jawab.json berisi contoh rekening koran 25 baris
mkdir -p /tmp/prev && node alat-uji/pratinjau.js 'Super Admin' "$PWD" > /tmp/prev/sa.html
(cd /tmp/prev && python3 -m http.server 8765 --bind 127.0.0.1)   # buka http://127.0.0.1:8765/sa.html
```

Peran lain: ganti `'Super Admin'` dengan `'Staff'`. Jangan menimpa properti getter (mis. `cekDobel`) lewat `jawab.json`:
`Object.assign` berhenti di situ dan sisa jawaban diabaikan.
