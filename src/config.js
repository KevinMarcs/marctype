// Configurações em JSON. A chave opcional digitada nas configurações fica cifrada (safeStorage).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gravarAtomico } = require('./historico');
const { termoValido } = require('./motor');

const PADRAO = {
  atalho: 'Alt+1',
  atalhoUltimo: 'Alt+Shift+1',           // cola de novo o último texto; vazio = desligado
  somInicio: true,                     // som curto quando o microfone já está captando
  microfone: '',                       // vazio = o padrão do Windows
  idiomas: { auto: false, principal: 'por', secundarios: ['eng', 'spa'] },
  modelo: 'scribe_v3',
  falaLimpa: true,
  iniciarComWindows: false,
  apagarAudiosDias: 30,
  dicionario: [],
  pastaAulas: path.join(os.homedir(), 'Documents'),   // onde a nota de cada aula é salva
  idiomaAula: 'pt-BR',
};
const MODELOS = ['scribe_v3', 'scribe_v2'];
const IDIOMAS = ['por', 'eng', 'spa', 'fra', 'deu', 'ita'];
const IDIOMAS_AULA = ['pt-BR', 'en', 'es'];

const FORMATO_ATALHO = /^[A-Za-z0-9+]{3,40}$/;
function atalhoUltimoValido(c, atalho) {
  if (c.atalhoUltimo === '') return '';
  const u = typeof c.atalhoUltimo === 'string' && FORMATO_ATALHO.test(c.atalhoUltimo) ? c.atalhoUltimo : PADRAO.atalhoUltimo;
  return u.toLowerCase() === atalho.toLowerCase() ? '' : u; // nunca igual ao atalho de gravar
}

function sanitizar(c = {}) {
  const idi = c.idiomas || {};
  const principal = IDIOMAS.includes(idi.principal) ? idi.principal : PADRAO.idiomas.principal;
  const secundarios = Array.isArray(idi.secundarios)
    ? [...new Set(idi.secundarios.filter((x) => IDIOMAS.includes(x) && x !== principal))] : PADRAO.idiomas.secundarios;
  const dias = Number(c.apagarAudiosDias);
  const atalho = typeof c.atalho === 'string' && FORMATO_ATALHO.test(c.atalho) ? c.atalho : PADRAO.atalho;
  return {
    atalho,
    atalhoUltimo: atalhoUltimoValido(c, atalho),
    somInicio: c.somInicio !== false,
    microfone: typeof c.microfone === 'string' ? c.microfone.slice(0, 300) : '',
    idiomas: { auto: idi.auto === true, principal, secundarios },
    modelo: MODELOS.includes(c.modelo) ? c.modelo : PADRAO.modelo,
    falaLimpa: c.falaLimpa !== false,
    iniciarComWindows: c.iniciarComWindows === true,
    apagarAudiosDias: Number.isFinite(dias) && dias >= 0 && dias <= 3650 ? Math.floor(dias) : PADRAO.apagarAudiosDias,
    dicionario: Array.isArray(c.dicionario) ? c.dicionario.filter(termoValido).map((t) => t.trim()).slice(0, 100) : [],
    pastaAulas: typeof c.pastaAulas === 'string' && c.pastaAulas.trim() && c.pastaAulas.length <= 400 ? c.pastaAulas.trim() : PADRAO.pastaAulas,
    idiomaAula: IDIOMAS_AULA.includes(c.idiomaAula) ? c.idiomaAula : PADRAO.idiomaAula,
  };
}

function abrir(pasta, cifra) {
  const arq = path.join(pasta, 'config.json');
  let cru = {};
  try { cru = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch {}
  let conf = sanitizar(cru);
  let chaveCifrada = typeof cru.chaveCifrada === 'string' ? cru.chaveCifrada : '';
  const salvar = () => gravarAtomico(arq, JSON.stringify({ ...conf, chaveCifrada }, null, 1));
  let chaveMemoria = '';   // chave decifrada, só na memória do processo principal
  return {
    // Decifra a chave guardada (se houver). Chamar uma vez na abertura.
    async iniciar() {
      chaveMemoria = '';
      if (chaveCifrada && cifra) { try { chaveMemoria = await cifra.decifrar(chaveCifrada); } catch {} }
    },
    obter: () => JSON.parse(JSON.stringify(conf)),
    salvar(novo) { conf = sanitizar(novo); salvar(); return this.obter(); },
    async guardarChave(texto) {
      if (!cifra || !(await cifra.disponivel())) throw new Error('Este Windows não permite guardar a chave cifrada.');
      const limpa = String(texto).trim();
      chaveCifrada = await cifra.cifrar(limpa); chaveMemoria = limpa; salvar();
    },
    apagarChave() { chaveCifrada = ''; chaveMemoria = ''; salvar(); },
    // Ordem: campo das configurações, depois a variável de ambiente (lida pelo processo principal).
    chave(ambiente) {
      if (chaveMemoria) return { valor: chaveMemoria, origem: 'campo' };
      if (ambiente) return { valor: ambiente, origem: 'ambiente' };
      return { valor: '', origem: null };
    },
  };
}

module.exports = { abrir, sanitizar, PADRAO, MODELOS, IDIOMAS };
