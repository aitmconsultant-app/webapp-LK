# WebApp LK Multi-Klien

## Pengaturan OCR nota (Script Properties)

Diatur di Apps Script > Project Settings > Script Properties. Ganti isi = langsung berlaku, tanpa deploy ulang.
Setelah mengubah, jalankan `cekGemini()` dari editor untuk melihat status semua penyedia di Log eksekusi.

| Property | Isi | Wajib |
|---|---|---|
| `GEMINI_API_KEY` | token Gemini (gratis saat uji coba, berbayar saat produksi) | ya* |
| `GEMINI_MODEL` | satu atau beberapa model dipisah koma, mis. `gemini-3.8-flash,gemini-3.8-flash-lite` | tidak |
| `OCR_CADANGAN` | vendor cadangan berurutan, mis. `claude,mistral` | tidak |
| `<NAMA>_API_KEY` | token vendor cadangan, mis. `CLAUDE_API_KEY`, `MISTRAL_API_KEY` | tidak |
| `<NAMA>_MODEL` | model vendor cadangan (Claude default `claude-haiku-5-5`) | vendor selain Claude |
| `<NAMA>_URL` | alamat `.../chat/completions` untuk vendor berformat OpenAI di luar daftar bawaan | vendor baru saja |

\* minimal satu penyedia harus terisi. Vendor bawaan: `claude`, `openai`, `mistral`, `openrouter`, `groq`.

Urutan: semua model Gemini, lalu vendor di `OCR_CADANGAN`. Penyedia yang gagal (sibuk, kuota, token salah) langsung
diganti penyedia berikutnya; token kosong = vendor tidak dipakai. Vendor berformat OpenAI hanya untuk foto (PDF dilewati).
Setiap nota mencatat penyedia yang dipakai/gagal di tab `_LOG` klien (aksi `ocr_nota`).

`OCR_HARIAN` adalah catatan internal hitungan OCR harian: jangan diisi atau diubah. Bila terhapus atau rusak, app membuatnya ulang.
