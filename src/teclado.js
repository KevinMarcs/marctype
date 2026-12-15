// Cola entre o Windows e a máquina do atalho.
// globalShortcut segura a combinação (o programa em foco não recebe o "1");
// uiohook-napi só avisa quando as teclas são soltas. Nenhuma tecla é registrada ou guardada.
const { globalShortcut, clipboard, ClipboardItem } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { criarMaquina } = require('./maquina-atalho');
const colagem = require('./colagem');

const MODIFICADORES = {
  alt: [UiohookKey.Alt, UiohookKey.AltRight],
  option: [UiohookKey.Alt, UiohookKey.AltRight],
  ctrl: [UiohookKey.Ctrl, UiohookKey.CtrlRight],
  control: [UiohookKey.Ctrl, UiohookKey.CtrlRight],
  commandorcontrol: [UiohookKey.Ctrl, UiohookKey.CtrlRight],
  shift: [UiohookKey.Shift, UiohookKey.ShiftRight],
  super: [UiohookKey.Meta, UiohookKey.MetaRight],
  meta: [UiohookKey.Meta, UiohookKey.MetaRight],
};
const ALT = [UiohookKey.Alt, UiohookKey.AltRight];

// "Alt+1" -> { modificadores: [[56,3640]], tecla: 2, temAlt: true }
function lerAtalho(acelerador) {
  const partes = String(acelerador).split('+').map((s) => s.trim()).filter(Boolean);
  if (partes.length < 2) throw new Error('Use ao menos um modificador e uma tecla, como Alt+1.');
  const nome = partes.pop();
  const mods = partes.map((p) => MODIFICADORES[p.toLowerCase()]);
  if (mods.some((m) => !m)) throw new Error('Modificador desconhecido no atalho.');
  const chave = nome.length === 1 ? nome.toUpperCase() : nome;
  const tecla = UiohookKey[chave] ?? UiohookKey[nome[0].toUpperCase() + nome.slice(1)];
  if (tecla === undefined) throw new Error('Tecla desconhecida no atalho.');
  const precisaNeutralizar = partes.some((p) => ['alt', 'option', 'super', 'meta'].includes(p.toLowerCase()));
  return { mods, tecla, precisaNeutralizar };
}

let teclasAbaixo = new Set();
let iniciado = false;
let ouvintes = {};

function iniciarHook() {
  if (iniciado) return;
  iniciado = true;
  uIOhook.on('keydown', (e) => { teclasAbaixo.add(e.keycode); ouvintes.baixo && ouvintes.baixo(e.keycode); });
  uIOhook.on('keyup', (e) => { teclasAbaixo.delete(e.keycode); ouvintes.cima && ouvintes.cima(e.keycode); });
  uIOhook.start();
}

const modificadorAbaixo = () => [...ALT, UiohookKey.Ctrl, UiohookKey.CtrlRight, UiohookKey.Shift,
  UiohookKey.ShiftRight, UiohookKey.Meta, UiohookKey.MetaRight].some((k) => teclasAbaixo.has(k));

// Registra o atalho. acoes: { iniciar, travou, enviar, cancelar }. neutralizar: liga/desliga o toque anti-menu.
function registrar(acelerador, acoes, { neutralizar = true } = {}) {
  const a = lerAtalho(acelerador);
  const maquina = criarMaquina({ acoes });
  const tocouNeutro = { feito: false };

  const ok = globalShortcut.register(acelerador, () => {
    // Alt ainda está preso: um toque numa tecla inofensiva impede o Windows de abrir a barra de menus ao soltar o Alt.
    if (neutralizar && a.precisaNeutralizar && !tocouNeutro.feito) {
      tocouNeutro.feito = true;
      uIOhook.keyTap(UiohookKey.F24);
    }
    maquina.aperto();
  });
  if (!ok) throw new Error('Outro programa já usa este atalho.');

  const combinacao = new Set([a.tecla, ...a.mods.flat()]);
  ouvintes.cima = (k) => {
    if (combinacao.has(k)) { tocouNeutro.feito = false; maquina.soltura(); }
  };
  ouvintes.baixo = () => {};
  iniciarHook();

  // Esc só é capturado enquanto há gravação, para não roubar o Esc de ninguém no resto do tempo.
  // Segurando o atalho (ex.: Alt preso), o Esc chega ao Windows como Alt+Esc (que troca de janela): por isso também
  // se captura "modificadores do atalho + Esc".
  const modsDoAtalho = String(acelerador).split('+').slice(0, -1).join('+');
  const escapes = ['Escape', ...(modsDoAtalho ? [`${modsDoAtalho}+Escape`] : [])];
  const escOn = () => { for (const e of escapes) { try { globalShortcut.register(e, () => maquina.esc()); } catch {} } };
  const escOff = () => { for (const e of escapes) { try { globalShortcut.unregister(e); } catch {} } };
  return { maquina, escOn, escOff, reiniciar: () => maquina.reiniciar(), desregistrar: () => { globalShortcut.unregister(acelerador); escOff(); ouvintes = {}; } };
}

// Atalho simples (sem segurar): cola o último texto. A repetição automática do Windows, com a tecla apertada,
// dispara o atalho várias vezes: só vale o primeiro de cada aperto (precisa de uma pausa de 1,1 s sem disparos).
function registrarUltimo(acelerador, aoAcionar, { neutralizar = true } = {}) {
  const a = lerAtalho(acelerador);
  let ultimoDisparo = 0;
  const ok = globalShortcut.register(acelerador, () => {
    const t = Date.now(); const repeticao = t - ultimoDisparo < 1100; ultimoDisparo = t;
    if (neutralizar && a.precisaNeutralizar) uIOhook.keyTap(UiohookKey.F24); // o Alt preso não pode abrir o menu
    if (!repeticao) aoAcionar();
  });
  if (!ok) throw new Error('Outro programa já usa este atalho.');
  iniciarHook();
  return { desregistrar: () => globalShortcut.unregister(acelerador) };
}

// Resolve true quando todos os modificadores foram soltos; false se passou do limite.
async function esperarModificadoresSoltos(limiteMs = 2500) {
  const fim = Date.now() + limiteMs;
  while (modificadorAbaixo() && Date.now() < fim) await new Promise((r) => setTimeout(r, 25));
  return !modificadorAbaixo();
}

// Guarda tudo o que a área de transferência oferece (texto, HTML, imagem...) como cópias em memória.
async function guardarArea() {
  const guardado = [];
  try {
    for (const item of await clipboard.read()) {
      const tipos = {};
      for (const tipo of item.types) {
        try {
          const dado = await item.getType(tipo);
          if (dado instanceof Blob) tipos[tipo] = new Blob([await dado.arrayBuffer()], { type: tipo });
        } catch {}
      }
      if (Object.keys(tipos).length) guardado.push(tipos);
    }
  } catch {}
  return guardado;
}

async function restaurarArea(guardado) {
  try {
    if (guardado.length) await clipboard.write(guardado.map((t) => new ClipboardItem(t)));
    else clipboard.clear();
  } catch {}
}

const area = {
  guardar: guardarArea,
  escrever: async (t) => { await clipboard.writeText(t); },
  ler: async () => clipboard.readText(),
  restaurar: restaurarArea,
};

// Colagens uma de cada vez: a devolução da área de transferência de uma não pode atropelar a próxima.
let fila = Promise.resolve();

// Cola o texto no programa em foco: guarda a área de transferência, coloca o texto, Ctrl+V, espera, restaura.
// Se outro programa mexeu na área durante a espera, não restaura. Se não der para colar, lança ErroColagem e o
// texto fica na área de transferência. Arquivos copiados no Explorer (CF_HDROP) e formatos próprios de programas podem não voltar.
function colar(texto, { aoColar } = {}) {
  const vez = fila.then(() => colagem.colar({
    texto, aoColar, area, dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
    modificadoresSoltos: () => esperarModificadoresSoltos(),
    teclas: () => { uIOhook.keyToggle(UiohookKey.Ctrl, 'down'); uIOhook.keyTap(UiohookKey.V); uIOhook.keyToggle(UiohookKey.Ctrl, 'up'); },
  }));
  fila = vez.catch(() => {});
  return vez;
}

function parar() {
  globalShortcut.unregisterAll();
  if (iniciado) { try { uIOhook.stop(); } catch {} iniciado = false; }
}

module.exports = { registrar, registrarUltimo, colar, parar, lerAtalho, ErroColagem: colagem.ErroColagem };
