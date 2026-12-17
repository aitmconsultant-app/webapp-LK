// Jalankan: node tests/namaGlobal.test.js
// Apps Script memuat semua file .js ke satu ruang global: dua fungsi/var bernama sama = yang dimuat terakhir menimpa
// yang lain tanpa pesan apa pun. Tes per file (require) tidak menangkap ini, jadi dicek di sini.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'src');
const asal = {};
fs.readdirSync(dir).filter(f => f.endsWith('.js')).forEach(f => {
  const isi = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const m of isi.matchAll(/^(?:function|var|const|let)\s+([A-Za-z0-9_$]+)/gm)) (asal[m[1]] = asal[m[1]] || []).push(f);
});
const dobel = Object.keys(asal).filter(n => asal[n].length > 1).map(n => n + ' di ' + asal[n].join(', '));
assert.deepStrictEqual(dobel, []);
console.log('namaGlobal.test.js OK');
