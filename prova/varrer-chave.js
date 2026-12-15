// Procura o valor de ELEVENLABS_API_KEY (em UTF-8 e UTF-16) dentro de pastas. Imprime só nomes e contagens, nunca o valor.
const fs = require('fs'); const path = require('path');
const chave = process.env.ELEVENLABS_API_KEY;
if (!chave) { console.log('Sem ELEVENLABS_API_KEY no ambiente: nada a procurar.'); process.exit(2); }
const formas = [Buffer.from(chave, 'utf8'), Buffer.from(chave, 'utf16le')];
let arquivos = 0, bytes = 0; const achados = [];
function varrer(pasta) {
  for (const e of fs.readdirSync(pasta, { withFileTypes: true })) {
    const p = path.join(pasta, e.name);
    if (e.isDirectory()) { varrer(p); continue; }
    if (!e.isFile()) continue;
    const b = fs.readFileSync(p); arquivos++; bytes += b.length;
    if (formas.some((f) => b.includes(f))) achados.push(p);
  }
}
for (const alvo of process.argv.slice(2)) varrer(alvo);
console.log(`${arquivos} arquivos, ${(bytes / 1048576).toFixed(0)} MB varridos. Arquivos com a chave: ${achados.length}`);
achados.forEach((a) => console.log('ACHOU EM', a));
process.exit(achados.length ? 1 : 0);
