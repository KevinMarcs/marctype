// Desenha o ícone do MarcType (quadrado arredondado azul da marca com barras de som) e grava PNG e ICO. Sem dependências.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const COR_FUNDO = [0, 31, 254], BRANCO = [255, 255, 255];
// barras (centro x, altura) em coordenadas de 0 a 1
const BARRAS = [[0.22, 0.26], [0.36, 0.5], [0.5, 0.7], [0.64, 0.46], [0.78, 0.24]];
const LARGURA_BARRA = 0.042;

function dentroCaixaArredondada(x, y, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function desenhar(tam) {
  const SS = 4, px = Buffer.alloc(tam * tam * 4);
  for (let j = 0; j < tam; j++) for (let i = 0; i < tam; i++) {
    let fundo = 0, barra = 0;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const x = (i + (si + .5) / SS) / tam, y = (j + (sj + .5) / SS) / tam;
      if (!dentroCaixaArredondada(x, y, 0.02, 0.02, 0.98, 0.98, 0.22)) continue;
      fundo++;
      if (BARRAS.some(([cx, h]) => dentroCaixaArredondada(x, y, cx - LARGURA_BARRA, 0.5 - h / 2, cx + LARGURA_BARRA, 0.5 + h / 2, LARGURA_BARRA))) barra++;
    }
    const total = SS * SS, o = (j * tam + i) * 4, a = fundo / total, t = fundo ? barra / fundo : 0;
    for (let c = 0; c < 3; c++) px[o + c] = Math.round(COR_FUNDO[c] * (1 - t) + BRANCO[c] * t);
    px[o + 3] = Math.round(a * 255);
  }
  return px;
}

function png(tam, px) {
  const bruto = Buffer.alloc((tam * 4 + 1) * tam);
  for (let j = 0; j < tam; j++) { bruto[j * (tam * 4 + 1)] = 0; px.copy(bruto, j * (tam * 4 + 1) + 1, j * tam * 4, (j + 1) * tam * 4); }
  const bloco = (tipo, dados) => {
    const t = Buffer.from(tipo), l = Buffer.alloc(4), c = Buffer.alloc(4);
    l.writeUInt32BE(dados.length); c.writeUInt32BE(zlib.crc32(Buffer.concat([t, dados])));
    return Buffer.concat([l, t, dados, c]);
  };
  const cab = Buffer.alloc(13); cab.writeUInt32BE(tam, 0); cab.writeUInt32BE(tam, 4); cab[8] = 8; cab[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cab), bloco('IDAT', zlib.deflateSync(bruto, { level: 9 })), bloco('IEND', Buffer.alloc(0))]);
}

function ico(imagens) {
  const cab = Buffer.alloc(6); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imagens.length, 4);
  let desloc = 6 + 16 * imagens.length; const dir = [];
  for (const { tam, dados } of imagens) {
    const e = Buffer.alloc(16); e[0] = tam >= 256 ? 0 : tam; e[1] = tam >= 256 ? 0 : tam; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(dados.length, 8); e.writeUInt32LE(desloc, 12); desloc += dados.length; dir.push(e);
  }
  return Buffer.concat([cab, ...dir, ...imagens.map((i) => i.dados)]);
}

const saida = path.join(__dirname, '..', 'assets');
fs.mkdirSync(saida, { recursive: true });
const tamanhos = [16, 24, 32, 48, 64, 128, 256];
const imagens = tamanhos.map((tam) => ({ tam, dados: png(tam, desenhar(tam)) }));
fs.writeFileSync(path.join(saida, 'icone.ico'), ico(imagens));
fs.writeFileSync(path.join(saida, 'icone.png'), imagens.find((i) => i.tam === 256).dados);
fs.writeFileSync(path.join(saida, 'bandeja.png'), imagens.find((i) => i.tam === 32).dados);
console.log('Ícones gravados em', saida);
