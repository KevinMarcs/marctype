// Histórico em JSON (escrita atômica) e áudios em arquivos. Sem Electron: recebe a pasta.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function dormir(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

// Escreve em arquivo temporário e renomeia.
function gravarAtomico(arquivo, conteudo) {
  const tmp = `${arquivo}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, conteudo);
  try { renomear(tmp, arquivo); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}

// No Windows o renomear pode falhar por instantes (antivírus, indexador): tenta de novo.
function renomear(de, para) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(de, para); return; }
    catch (e) { if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; dormir(50); }
  }
}

function abrir(pasta) {
  const arqJson = path.join(pasta, 'historico.json');
  const pastaAudio = path.join(pasta, 'audio');
  fs.mkdirSync(pastaAudio, { recursive: true });
  let itens = [];
  if (fs.existsSync(arqJson)) {
    try { itens = JSON.parse(fs.readFileSync(arqJson, 'utf8')).itens || []; }
    catch { // arquivo estragado: guarda uma cópia e começa de novo, sem perder os áudios
      try { fs.renameSync(arqJson, `${arqJson}.estragado-${Date.now()}`); } catch {}
    }
  }
  const salvar = () => gravarAtomico(arqJson, JSON.stringify({ versao: 1, itens }, null, 1));
  const caminho = (nome) => path.join(pastaAudio, nome);
  const achar = (id) => itens.find((i) => i.id === id);

  return {
    pastaAudio,
    listar: () => itens.map((i) => ({ ...i })).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)),
    obter: (id) => { const i = achar(id); return i ? { ...i } : null; },
    criar(dados = {}) {
      const item = { id: crypto.randomUUID(), criadoEm: new Date().toISOString(), duracaoMs: null,
        estado: 'gravando', texto: '', erro: '', audio: null, ...dados };
      itens.push(item); salvar(); return { ...item };
    },
    atualizar(id, mudancas) {
      const i = achar(id); if (!i) return null;
      Object.assign(i, mudancas); salvar(); return { ...i };
    },
    remover(id) {
      const i = achar(id); if (!i) return false;
      if (i.audio) { try { fs.unlinkSync(caminho(i.audio)); } catch {} }
      try { fs.unlinkSync(caminho(`${id}.part`)); } catch {}
      itens = itens.filter((x) => x.id !== id); salvar(); return true;
    },
    caminhoParte: (id) => caminho(`${id}.part`),
    caminhoAudio: (nome) => caminho(nome),
    // Fecha o arquivo .part como áudio definitivo.
    finalizarParte(id, extensao = 'webm') {
      const nome = `${id}.${extensao}`;
      renomear(caminho(`${id}.part`), caminho(nome));
      return nome;
    },
    // Na abertura do app: o que ficou "gravando" ou "transcrevendo" vira "pendente"; sobra de .part vira entrada.
    recuperar() {
      let n = 0;
      for (const i of itens) {
        if (i.estado === 'gravando' || i.estado === 'transcrevendo') {
          const parte = caminho(`${i.id}.part`);
          if (fs.existsSync(parte) && !i.audio) {
            if (fs.statSync(parte).size > 0) i.audio = this.finalizarParte(i.id); else { fs.unlinkSync(parte); }
          }
          if (i.audio) { i.estado = 'pendente'; i.erro = 'O app foi fechado antes de terminar. Tente de novo.'; }
          else { i.estado = 'pendente'; i.erro = 'Gravação vazia.'; i.vazio = true; }
          n++;
        }
      }
      for (const f of fs.readdirSync(pastaAudio)) {
        if (!f.endsWith('.part')) continue;
        const id = f.slice(0, -5);
        if (achar(id)) continue;
        const nome = this.finalizarParte(id);
        itens.push({ id, criadoEm: fs.statSync(caminho(nome)).mtime.toISOString(), duracaoMs: null,
          estado: 'pendente', texto: '', erro: 'O app foi fechado antes de terminar. Tente de novo.', audio: nome });
        n++;
      }
      itens = itens.filter((i) => !i.vazio);
      if (n) salvar();
      return n;
    },
    // Itens "ok": apaga o áudio com mais de N dias e o texto fica. Itens "cancelado": sem texto, não sobra nada
    // para guardar, então o item inteiro sai. Pendentes nunca perdem o áudio.
    limparAudiosAntigos(dias, agora = Date.now()) {
      if (!(dias > 0)) return 0;
      let n = 0; const sairam = new Set();
      for (const i of itens) {
        if ((i.estado === 'ok' || i.estado === 'cancelado') && i.audio && agora - Date.parse(i.criadoEm) > dias * 86400000) {
          try { fs.unlinkSync(caminho(i.audio)); } catch {}
          i.audio = null; n++;
          if (i.estado === 'cancelado') sairam.add(i.id);
        }
      }
      if (sairam.size) itens = itens.filter((i) => !sairam.has(i.id));
      if (n) salvar();
      return n;
    },
  };
}

module.exports = { abrir, gravarAtomico, renomear };
