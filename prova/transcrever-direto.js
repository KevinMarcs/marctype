// Manda UM arquivo de áudio direto ao motor (a mesma função e os mesmos campos do app) e imprime só o texto.
// Serve para comparar o áudio original com o que o app gravou (item K) e para testar um modelo (item J).
// Uso: node prova/transcrever-direto.js <arquivo> [modelo]     Cada execução = 1 chamada real à API.
// A chave vem de ELEVENLABS_API_KEY e nunca é impressa. Se MARCTYPE_TESTE_CONTAGEM apontar para um arquivo, anota a chamada lá.
const fs = require('fs'); const path = require('path');
const motor = require('../src/motor');
const arq = process.argv[2]; const modelo = process.argv[3] || 'scribe_v3';
if (!arq || !process.env.ELEVENLABS_API_KEY) { console.error('Uso: node prova/transcrever-direto.js <arquivo> [modelo]  (precisa de ELEVENLABS_API_KEY)'); process.exit(2); }
const MIME = { '.webm': 'audio/webm', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
(async () => {
  if (process.env.MARCTYPE_TESTE_CONTAGEM) fs.appendFileSync(process.env.MARCTYPE_TESTE_CONTAGEM, `${Date.now()}\n`);
  const audio = fs.readFileSync(arq);
  const { texto } = await motor.transcrever({ chave: process.env.ELEVENLABS_API_KEY, audio, nomeArquivo: path.basename(arq), tipo: MIME[path.extname(arq)] || 'audio/webm',
    config: { modelo, auto: false, principal: 'por', secundarios: ['eng', 'spa'], falaLimpa: true, dicionario: [] }, tempoLimiteMs: 90000 });
  console.log(`${path.basename(arq)} (${audio.length} bytes, ${modelo}):`);
  console.log(JSON.stringify(texto));
})().catch((e) => { console.error('erro:', e.message); process.exit(1); });
