// Jalankan: node tests/narasi.test.js
const assert = require('assert');
global.NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const N = require('../src/Narasi.js');

assert.strictEqual(N.labelPeriode_(3, 2026), 'Bulan Maret 2026');
assert.strictEqual(N.labelPeriode_('Tahunan', 2026), 'Tahun 2026');

const lap = [{ nama: 'Laba Rugi', judul: ['PT A', 'LAPORAN LABA RUGI'], header: ['No', 'Uraian', 'Bulan Ini'], baris: [['1', 'Penjualan ', '1.000']] }];
const p = N.promptNarasi_('PT A', 'Bulan Maret 2026', lap, 'Contoh gaya.');
assert.ok(p.startsWith('<contoh_gaya>\nContoh gaya.\n</contoh_gaya>'));
assert.ok(p.includes('## Laba Rugi\nPT A\nLAPORAN LABA RUGI\nNo | Uraian | Bulan Ini\n1 | Penjualan | 1.000'));
assert.ok(!N.promptNarasi_('PT A', 'X', lap, '').includes('contoh_gaya'));

const jawab = (o) => JSON.stringify(o);
assert.strictEqual(N.bacaJawabanClaude_(jawab({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' Narasi. ' }] })), 'Narasi.');
assert.match(N.bacaJawabanClaude_(jawab({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Pot' }] })), /TERPOTONG/);
assert.throws(() => N.bacaJawabanClaude_(jawab({ stop_reason: 'refusal', content: [] })), /menolak/);
assert.throws(() => N.bacaJawabanClaude_(jawab({ stop_reason: 'end_turn', content: [] })), /tidak memberikan/);
assert.throws(() => N.bacaJawabanClaude_('bukan json'), /tidak bisa dibaca/);

assert.match(N.pesanGagalClaude_(401, '', 'm'), /ANTHROPIC_API_KEY/);
assert.match(N.pesanGagalClaude_(400, '{"error":{"message":"bad"}}', 'm'), /400\): bad/);

assert.deepStrictEqual(N.pecahParagraf_('Satu\nbaris dua.\r\n\r\n  \n\nTiga.  '), ['Satu baris dua.', 'Tiga.']);
assert.deepStrictEqual(N.pecahParagraf_('  \n '), []);
console.log('narasi.test.js OK');
