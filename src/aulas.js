// Aulas: registro em JSON, áudio em partes, recuperação, linha do tempo e montagem da nota. Sem Electron: recebe as pastas.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { gravarAtomico, renomear } = require('./historico');

const ESTADOS_ABERTOS = ['gravando', 'transcrevendo'];

// ---------- tempo ----------
const dois = (n) => String(n).padStart(2, '0');
function partesDoTempo(seg) {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}
// mm:ss, ou h:mm:ss a partir de uma hora.
function formatarDuracao(seg) {
  const { h, m, s } = partesDoTempo(seg);
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`;
}
const formatarMarca = (seg) => `[${formatarDuracao(seg)}]`;
const formatarData = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const tituloPadrao = (d) => `${formatarData(d)} ${dois(d.getHours())}h${dois(d.getMinutes())}`;

// ---------- nomes ----------
const RESERVADOS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
// Tira o que o Windows e o Obsidian não aceitam em nome de arquivo (inclusive # ^ [ ] |), controles e marcas invisíveis.
function limparNomeArquivo(texto, max = 100) {
  let t = String(texto == null ? '' : texto).normalize('NFC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/[\\/:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  t = Array.from(t).slice(0, max).join('');
  t = t.replace(/^[.\s]+|[.\s]+$/g, '');
  if (RESERVADOS.test(t)) t += '_';
  return t;
}
// Título de linha única para o H1 da nota (mantém acentos e pontuação; só tira quebras e controles).
function limparTitulo(texto) {
  return String(texto == null ? '' : texto).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}
// { nome: para o arquivo, h1: para o título dentro da nota }. Vazio (ou só caracteres inválidos) -> data e hora.
function titulos(digitado, data, pasta = '') {
  const padrao = tituloPadrao(data);
  const h1 = limparTitulo(digitado);
  // Espaço no caminho: 260 caracteres no Windows, menos a pasta, o prefixo e o sufixo " (99).md".
  const max = Math.max(20, Math.min(100, 240 - String(pasta).length - 'Aula - '.length - ' (99).md'.length));
  const nome = limparNomeArquivo(h1, max);
  return { nome: nome || padrao, h1: h1 && nome ? h1 : padrao };
}

// ---------- linha do tempo ----------
// Cada parte é um arquivo de áudio com tempo próprio. A parte começa na marca em que foi aberta (relógio da aula), nunca antes do
// fim da anterior. A duração vem da Deepgram (duracaoSeg) e, na falta, da medida na gravação.
function linhaDoTempo(partes) {
  let fim = 0; const deslocamentos = [];
  for (const p of partes) {
    const dur = Number.isFinite(p.duracaoSeg) ? p.duracaoSeg : Number.isFinite(p.duracaoMs) ? p.duracaoMs / 1000 : 0;
    const desl = Number.isFinite(p.inicioMs) ? Math.max(p.inicioMs / 1000, fim) : fim;
    deslocamentos.push(desl); fim = desl + dur;
  }
  return { deslocamentos, totalSeg: fim };
}
// Junta os parágrafos de todas as partes, na ordem, com a marca de tempo da aula inteira.
function juntarParagrafos(partes) {
  const { deslocamentos, totalSeg } = linhaDoTempo(partes);
  const paragrafos = [];
  partes.forEach((p, i) => { for (const g of p.texto || []) paragrafos.push({ inicio: deslocamentos[i] + (Number(g.inicio) || 0), texto: g.texto }); });
  return { paragrafos, totalSeg };
}

// ---------- nota ----------
function montarNota({ titulo, data, totalSeg, paragrafos }) {
  const corpo = paragrafos.map((p) => `${formatarMarca(p.inicio)} ${String(p.texto).replace(/\s*\n\s*/g, ' ').trim()}`).join('\n\n');
  return `---\ntags: [aula, transcricao]\ndata: ${formatarData(data)}\nduracao: "${formatarDuracao(totalSeg)}"\n---\n\n# ${titulo}\n\n> Transcrição automática. Pode ter erros em siglas e nomes.\n\n${corpo}\n`;
}

class ErroNota extends Error {}
function traduzirErro(e, pasta) {
  if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return new ErroNota(`A pasta das notas não existe: ${pasta}. Crie a pasta ou escolha outra em Configurações.`);
  if (e && ['EACCES', 'EPERM', 'EROFS'].includes(e.code)) return new ErroNota(`Sem permissão para salvar na pasta das notas: ${pasta}.`);
  return new ErroNota(`Não consegui salvar a nota (${(e && e.code) || 'erro'}).`);
}
// Grava a nota sem nunca sobrescrever: escreve num temporário na própria pasta e liga ao nome final (falha se já existir;
// então tenta (2), (3)...). Pasta que não existe não é criada. Devolve o caminho gravado.
function gravarNotaNova(pasta, nomeTitulo, conteudo) {
  const tmp = path.join(pasta, `.marctype-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
  try { fs.writeFileSync(tmp, conteudo, { flag: 'wx' }); } catch (e) { throw traduzirErro(e, pasta); }
  try {
    for (let n = 1; n < 1000; n++) {
      const destino = path.join(pasta, `Aula - ${nomeTitulo}${n > 1 ? ` (${n})` : ''}.md`);
      try { fs.linkSync(tmp, destino); return destino; }
      catch (e) {
        if (e.code === 'EEXIST') continue;
        if (['EPERM', 'EINVAL', 'ENOSYS', 'EXDEV', 'ENOTSUP', 'EISDIR'].includes(e.code)) {   // sistema de arquivos sem link: grava direto, ainda sem sobrescrever
          try { fs.writeFileSync(destino, conteudo, { flag: 'wx' }); return destino; } catch (e2) { if (e2.code === 'EEXIST') continue; throw traduzirErro(e2, pasta); }
        }
        throw traduzirErro(e, pasta);
      }
    }
    throw new ErroNota('Não achei um nome livre para a nota.');
  } finally { try { fs.unlinkSync(tmp); } catch {} }
}

// ---------- registro e arquivos ----------
function abrir(pastaDados) {
  const arqJson = path.join(pastaDados, 'aulas.json');
  const pastaAudio = path.join(pastaDados, 'aulas');
  fs.mkdirSync(pastaAudio, { recursive: true });
  let itens = [];
  if (fs.existsSync(arqJson)) {
    try { itens = JSON.parse(fs.readFileSync(arqJson, 'utf8')).itens || []; }
    catch { try { fs.renameSync(arqJson, `${arqJson}.estragado-${Date.now()}`); } catch {} }
  }
  const salvar = () => gravarAtomico(arqJson, JSON.stringify({ versao: 1, itens }, null, 1));
  const caminho = (nome) => path.join(pastaAudio, nome);
  const achar = (id) => itens.find((i) => i.id === id);
  const apagarArquivo = (nome) => { try { fs.unlinkSync(caminho(nome)); } catch {} };
  const copia = (i) => JSON.parse(JSON.stringify(i));

  const api = {
    pastaAudio,
    listar: () => itens.map(copia).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    obter: (id) => { const i = achar(id); return i ? copia(i) : null; },
    criar(dados = {}) {
      const item = { id: crypto.randomUUID(), criadoEm: new Date().toISOString(), titulo: '', idioma: 'pt-BR', estado: 'gravando',
        erro: '', aviso: '', duracaoMs: null, partes: [], nota: '', ...dados };
      itens.push(item); salvar(); return copia(item);
    },
    atualizar(id, mudancas) { const i = achar(id); if (!i) return null; Object.assign(i, mudancas); salvar(); return copia(i); },
    caminhoParteAberta: (id, n) => caminho(`${id}-${n}.part`),
    caminhoAudio: (nome) => caminho(nome),
    // Abre a próxima parte: registra primeiro (para a recuperação achar o arquivo) e cria o .part vazio.
    abrirParte(id, inicioMs) {
      const i = achar(id); if (!i) return null;
      const n = i.partes.length ? i.partes[i.partes.length - 1].n + 1 : 1;
      i.partes.push({ n, arquivo: `${id}-${n}.webm`, inicioMs: Math.max(0, Math.round(inicioMs)), duracaoMs: null, som: null, aberta: true });
      salvar();
      fs.writeFileSync(caminho(`${id}-${n}.part`), '');
      return n;
    },
    atualizarParte(id, n, mudancas) {
      const p = (achar(id) || { partes: [] }).partes.find((x) => x.n === n); if (!p) return null;
      Object.assign(p, mudancas); salvar(); return { ...p };
    },
    // Fecha o .part como áudio definitivo. Parte vazia sai do registro. Devolve true se sobrou áudio.
    fecharParte(id, n, { duracaoMs = null, som = null } = {}) {
      const i = achar(id); const p = i && i.partes.find((x) => x.n === n); if (!p) return false;
      const parte = caminho(`${id}-${n}.part`);
      let tamanho = 0; try { tamanho = fs.statSync(parte).size; } catch {}
      if (!tamanho) { try { fs.unlinkSync(parte); } catch {} i.partes = i.partes.filter((x) => x !== p); salvar(); return false; }
      renomear(parte, caminho(p.arquivo));
      Object.assign(p, { aberta: false, duracaoMs: duracaoMs == null ? null : Math.round(duracaoMs), som });
      salvar(); return true;
    },
    // Apaga o áudio e o registro. Nunca mexe na nota.
    remover(id) {
      const i = achar(id); if (!i) return false;
      for (const p of i.partes) { apagarArquivo(p.arquivo); apagarArquivo(`${id}-${p.n}.part`); }
      itens = itens.filter((x) => x !== i); salvar(); return true;
    },
    // Na abertura do app: aula que ficou "gravando" ou "transcrevendo" vira "pendente" (nada é transcrito sozinho, para não
    // gastar sem pedir); parte aberta é fechada com o que já estava em disco; .part sem registro vira uma aula pendente.
    recuperar() {
      let n = 0;
      for (const i of itens) {
        if (!ESTADOS_ABERTOS.includes(i.estado)) continue;
        for (const p of [...i.partes]) if (p.aberta) api.fecharParte(i.id, p.n);
        const temAudio = i.partes.some((p) => p.arquivo && fs.existsSync(caminho(p.arquivo)));
        i.estado = 'pendente';
        i.erro = temAudio ? 'O app foi fechado antes de terminar. Use "Tentar de novo" para transcrever a aula.' : 'A gravação ficou vazia.';
        if (!temAudio) i.vazia = true;
        n++;
      }
      for (const f of fs.readdirSync(pastaAudio)) {
        const m = /^(.+)-(\d+)\.part$/.exec(f); if (!m) continue;
        const [, id, num] = m; const n2 = Number(num);
        let item = achar(id);
        if (item && item.partes.some((p) => p.n === n2)) continue;   // o dono do registro cuida
        if (!item) {
          item = { id, criadoEm: fs.statSync(caminho(f)).mtime.toISOString(), titulo: '', idioma: 'pt-BR', estado: 'pendente',
            erro: 'O app foi fechado antes de terminar. Use "Tentar de novo" para transcrever a aula.', aviso: '', duracaoMs: null, partes: [], nota: '' };
          itens.push(item);
        }
        item.partes.push({ n: n2, arquivo: `${id}-${n2}.webm`, inicioMs: null, duracaoMs: null, som: null, aberta: true });
        item.partes.sort((a, b) => a.n - b.n);
        if (!api.fecharParte(id, n2) && !item.partes.length) item.vazia = true;
        n++;
      }
      itens = itens.filter((i) => !i.vazia);
      for (const i of itens) delete i.vazia;
      if (n) salvar();
      return n;
    },
    // Aulas prontas: apaga o áudio com mais de N dias (a nota e o registro ficam). Nunca mexe em aula que ainda não virou nota.
    limparAudiosAntigos(dias, agora = Date.now()) {
      if (!(dias > 0)) return 0;
      let n = 0;
      for (const i of itens) {
        if (i.estado !== 'pronta' || agora - Date.parse(i.criadoEm) <= dias * 86400000) continue;
        for (const p of i.partes) if (p.arquivo) { apagarArquivo(p.arquivo); p.arquivo = null; n++; }
      }
      if (n) salvar();
      return n;
    },
  };
  return api;
}

module.exports = { abrir, formatarDuracao, formatarMarca, formatarData, tituloPadrao, limparNomeArquivo, limparTitulo, titulos,
  linhaDoTempo, juntarParagrafos, montarNota, gravarNotaNova, ErroNota };
