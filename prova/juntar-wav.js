// Junta wavs (16 kHz mono 16 bits) com pausas curtas. Uso: node juntar-wav.js saida.wav a.wav b.wav ...
const fs = require('fs');
const [saida, ...entradas] = process.argv.slice(2);
const pcm = (arq) => { const b = fs.readFileSync(arq); const i = b.indexOf('data'); return b.subarray(i + 8, i + 8 + b.readUInt32LE(i + 4)); };
const pausa = Buffer.alloc(16000 * 2 * 0.5), fim = Buffer.alloc(16000 * 2 * 1.2);
const dados = Buffer.concat([pausa, ...entradas.flatMap((e) => [pcm(e), pausa]), fim]);
const cab = Buffer.alloc(44);
cab.write('RIFF', 0); cab.writeUInt32LE(36 + dados.length, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16);
cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22); cab.writeUInt32LE(16000, 24); cab.writeUInt32LE(32000, 28);
cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(dados.length, 40);
fs.writeFileSync(saida, Buffer.concat([cab, dados]));
console.log(saida, (dados.length / 32000).toFixed(1) + ' s');
