// MarcType: processo principal. Liga atalho, gravação, motor, histórico, janelas e bandeja.
const { app, BrowserWindow, Tray, Menu, ipcMain, session, screen, nativeImage, nativeTheme, safeStorage, clipboard, desktopCapturer, powerSaveBlocker, dialog, shell, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

// Ganchos de teste: só existem no pacote de teste. No instalador este arquivo não vai, e T fica vazio.
let T = {};
try { T = require('./gancho-teste'); } catch {}

if (T.userData) app.setPath('userData', path.resolve(T.userData));
app.setName('MarcType');
if (!app.requestSingleInstanceLock()) { app.quit(); return; }

const motor = require('./motor');
const historico = require('./historico');
const configuracao = require('./config');
const teclado = require('./teclado');
const au = require('./aulas');
const motorAula = require('./motor-aula');

const oculto = process.argv.includes('--oculto');
const assets = path.join(__dirname, '..', 'assets');
const MIME = { webm: 'audio/webm', wav: 'audio/wav', ogg: 'audio/ogg', mp3: 'audio/mpeg' };
const CANCELA_DESCARTA_MS = 500;          // Esc com menos de meio segundo de gravação descarta de vez
const DESFAZER_MS = 5000;                 // tempo do botão "Desfazer" depois de um cancelamento
const LIMITE_GRAVACAO_MS = T.limiteMs || 20 * 60 * 1000;
const AVISO_ANTES_MS = T.avisoAntesMs || 60 * 1000;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const rotuloTempo = (ms) => (ms >= 60000 && ms % 60000 === 0 ? `${ms / 60000} min` : `${Math.round(ms / 1000)} s`);

let segurarMouseAte = 0, botaoAtual = false;
let janela = null, barra = null, bandeja = null, saindo = false;
let cfg, hist, aulas, atalho = null, atalhoUltimo = null, gravando = null, ambiente = '', ambienteAula = '';
let erroAtalho = '', erroUltimo = '', cifraDisponivel = false;
let temporizadorBarra = null;
let transcrevendoVivo = 0;                // transcrições que vão colar o texto: enquanto houver, não se grava de novo
const emTranscricao = new Set();          // ids em transcrição: o mesmo item não vai duas vezes e não pode ser apagado
let desfazer = null;                      // { id, timer }: cancelamento que ainda pode ser desfeito
let textoParaCopiar = '';                 // texto da última colagem que falhou (botão Copiar da barrinha)

// ---------- chave ----------
function lerChaveDoAmbiente(nome = 'ELEVENLABS_API_KEY') {
  return new Promise((resolve) => {
    if (process.env[nome]) return resolve(process.env[nome]);
    // Programa aberto antes de a variável existir: lê direto do registro do usuário.
    execFile('reg', ['query', 'HKCU\\Environment', '/v', nome], { windowsHide: true }, (erro, saida) => {
      const m = !erro && new RegExp(`${nome}\\s+REG_(?:EXPAND_)?SZ\\s+(\\S+)`).exec(saida);
      resolve(m ? m[1] : '');
    });
  });
}
// Chave da Deepgram (aulas): só da variável de ambiente. Vazia? Relê na hora do uso, porque a variável pode ter sido criada depois.
async function chaveAula() { if (!ambienteAula) ambienteAula = await lerChaveDoAmbiente('DEEPGRAM_API_KEY'); return ambienteAula; }
const chaveAtual = () => cfg.chave(ambiente);

// ---------- histórico e janelas ----------
function avisarJanela() { if (janela && !janela.isDestroyed()) janela.webContents.send('hist:mudou'); }

function criarJanelaWeb(opcoes, arquivo) {
  const w = new BrowserWindow({
    ...opcoes, icon: path.join(assets, 'icone.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.loadFile(path.join(__dirname, 'ui', arquivo));
  return w;
}

function criarJanela() {
  janela = criarJanelaWeb({ width: 960, height: 680, minWidth: 640, minHeight: 480, show: false, title: 'MarcType',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16181b' : '#f6f7f8' }, 'index.html');
  janela.removeMenu();
  janela.once('ready-to-show', () => { if (!oculto) janela.show(); });
  janela.on('close', (e) => { if (!saindo) { e.preventDefault(); janela.hide(); } });
}

// A barrinha nunca pega o foco (focusable: false). Sem botão, o mouse atravessa a janela; com botão (Desfazer,
// Copiar) a janela aceita o clique, que também não tira o foco do programa em uso.
function criarBarra() {
  barra = criarJanelaWeb({ width: 380, height: 56, show: false, frame: false, transparent: true, resizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false }, 'barra.html');
  barra.setIgnoreMouseEvents(true);
  barra.setAlwaysOnTop(true, 'screen-saver');
}

function mostrarBarra(estado, msg = '', esconderEm = 0, botao = '') {
  if (!barra || barra.isDestroyed()) return;
  clearTimeout(temporizadorBarra);
  const tela = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const [l, a] = barra.getSize();
  barra.setPosition(Math.round(tela.x + (tela.width - l) / 2), Math.round(tela.y + tela.height - a - 14));
  botaoAtual = !!botao;
  // Logo depois de um clique num botão, a barrinha segura o mouse por um instante: um segundo clique (duplo clique) não pode
  // atravessar a janela e cair no programa que está embaixo, tirando o foco dele.
  const segurar = Date.now() < segurarMouseAte;
  barra.setIgnoreMouseEvents(!botao && !segurar);
  if (!botao && segurar) setTimeout(() => { if (barra && !barra.isDestroyed() && !botaoAtual) barra.setIgnoreMouseEvents(true); }, segurarMouseAte - Date.now() + 30);
  barra.webContents.send('barra:estado', { estado, msg, botao });
  if (!barra.isVisible()) barra.showInactive();
  if (esconderEm) temporizadorBarra = setTimeout(esconderBarra, esconderEm);
}
function esconderBarra() {
  clearTimeout(temporizadorBarra);
  if (barra && !barra.isDestroyed()) { barra.setIgnoreMouseEvents(true); barra.hide(); }
}

// ---------- gravação ----------
function limparTemporizadoresGravacao(g) { clearTimeout(g.tAviso); clearTimeout(g.tLimite); }

function limparDesfazer() { if (desfazer) { clearTimeout(desfazer.timer); desfazer = null; } }

function oferecerDesfazer(id) {
  limparDesfazer();
  desfazer = { id, timer: setTimeout(() => { desfazer = null; }, DESFAZER_MS) };
  mostrarBarra('cancelado', '', DESFAZER_MS, 'desfazer');
}

// Devolve false quando recusa (a máquina do atalho então não considera que há gravação).
function iniciarGravacao() {
  if (gravando) { mostrarBarra('erro', 'Um instante, ainda estou fechando a gravação anterior.', 2200); return false; }
  if (transcrevendoVivo > 0) { mostrarBarra('erro', 'Ainda transcrevendo. Espere terminar para gravar de novo.', 2800); return false; }
  limparDesfazer();
  const item = hist.criar({ estado: 'gravando' });
  fs.writeFileSync(hist.caminhoParte(item.id), '');
  atalho.escOn();   // primeiro de tudo: o Esc não pode chegar ao Windows como Alt+Esc enquanto o resto começa
  const g = { id: item.id, inicio: Date.now(), modo: 'gravando', parando: false, cancelando: false, semSom: false };
  g.tAviso = setTimeout(() => { if (gravando === g && !g.parando) mostrarBarra(g.modo, `Faltam ${rotuloTempo(AVISO_ANTES_MS)} para o limite de ${rotuloTempo(LIMITE_GRAVACAO_MS)}.`); }, LIMITE_GRAVACAO_MS - AVISO_ANTES_MS);
  g.tLimite = setTimeout(() => {
    if (gravando !== g || g.parando) return;
    atalho.reiniciar(); pararGravacao(`Limite de ${rotuloTempo(LIMITE_GRAVACAO_MS)}. Transcrevendo...`);
  }, LIMITE_GRAVACAO_MS);
  gravando = g;
  barra.webContents.send('rec:iniciar', { id: item.id, microfone: cfg.obter().microfone, quente: !T.semQuente, somInicio: cfg.obter().somInicio });
  mostrarBarra('gravando');
  avisarJanela();
  return true;
}

function pararGravacao(msg = '') {
  atalho.escOff();
  if (!gravando || gravando.parando) return;
  gravando.parando = true; limparTemporizadoresGravacao(gravando);
  barra.webContents.send('rec:parar');
  mostrarBarra('transcrevendo', msg);
}

// Cancelar: toque curto sem segundo toque descarta na hora. Esc (ou um toque logo depois de travar) para a gravação e,
// quando o áudio chega, decide: menos de meio segundo descarta; mais que isso guarda como "Cancelado" com botão Desfazer.
function cancelarGravacao(motivo) {
  atalho.escOff();
  if (!gravando) { esconderBarra(); return; }
  const g = gravando; limparTemporizadoresGravacao(g);
  if (motivo === 'toque-curto') {
    gravando = null;
    barra.webContents.send('rec:cancelar');
    hist.remover(g.id);
    esconderBarra(); avisarJanela();
    return;
  }
  g.cancelando = true; g.parando = true;
  barra.webContents.send('rec:parar');
}

ipcMain.on('rec:chunk', (e, id, dados) => {
  if (e.sender !== barra?.webContents || !gravando || gravando.id !== id || !(dados instanceof Uint8Array)) return;
  fs.appendFileSync(hist.caminhoParte(id), dados);
});

// Fecha a gravação (veio o fim normal, ou o microfone sumiu, ou deu erro com áudio já guardado).
async function encerrarGravacao(g, duracaoMs) {
  const id = g.id;
  const parte = hist.caminhoParte(id);
  const vazio = !(duracaoMs >= motor.MIN_AUDIO_MS) || !fs.existsSync(parte) || fs.statSync(parte).size === 0;
  if (g.cancelando) {
    if (vazio || duracaoMs < CANCELA_DESCARTA_MS) { hist.remover(id); esconderBarra(); avisarJanela(); return; }
    try {
      const audio = hist.finalizarParte(id);
      hist.atualizar(id, { estado: 'cancelado', audio, duracaoMs: Math.round(duracaoMs), erro: '' });
      avisarJanela(); oferecerDesfazer(id);
    } catch (erro) {
      hist.atualizar(id, { estado: 'pendente', erro: 'Não consegui fechar o arquivo de áudio. Abra o MarcType de novo para recuperar.', duracaoMs: Math.round(duracaoMs) });
      avisarJanela(); mostrarBarra('erro', 'Não consegui salvar o áudio.', 4000);
      console.error('cancelar', erro.code || erro.name);
    }
    return;
  }
  if (vazio) {
    hist.remover(id); mostrarBarra('erro', 'Fala muito curta', 1800); avisarJanela(); return;
  }
  try {
    const audio = hist.finalizarParte(id);
    hist.atualizar(id, { estado: 'transcrevendo', audio, duracaoMs: Math.round(duracaoMs) });
    avisarJanela();
    await transcreverItem(id, true);
  } catch (erro) {
    // O áudio continua em disco (.part ou .webm): fica Pendente em vez de travar a barra.
    const parteAinda = fs.existsSync(parte);
    hist.atualizar(id, { estado: 'pendente', erro: 'Não consegui fechar o arquivo de áudio. Abra o MarcType de novo para recuperar.', duracaoMs: Math.round(duracaoMs) });
    avisarJanela(); mostrarBarra('erro', 'Não consegui salvar o áudio.', 4000);
    console.error('rec:fim', erro.code || erro.name, parteAinda);
  }
}

ipcMain.on('rec:fim', (e, id, duracaoMs) => {
  if (e.sender !== barra?.webContents || !gravando || gravando.id !== id) return;
  const g = gravando; gravando = null; limparTemporizadoresGravacao(g); atalho.escOff();
  encerrarGravacao(g, duracaoMs);
});

// A barrinha avisa: sem som nos primeiros 2 s, som voltou, ou o microfone sumiu no meio da gravação.
ipcMain.on('rec:aviso', (e, id, tipo) => {
  if (e.sender !== barra?.webContents || !gravando || gravando.id !== id) return;
  const g = gravando;
  if (tipo === 'sem-som' && !g.parando) { g.semSom = true; mostrarBarra(g.modo, 'Não estou ouvindo nada. Confira o microfone.'); }
  else if (tipo === 'som' && g.semSom) { g.semSom = false; if (!g.parando) mostrarBarra(g.modo); }
  else if (tipo === 'perdeu' && !g.parando) {
    // O microfone sumiu: para e transcreve o que já foi captado (o fim chega logo em seguida).
    g.parando = true; limparTemporizadoresGravacao(g); atalho.reiniciar(); atalho.escOff();
    mostrarBarra('transcrevendo', 'O microfone parou. Transcrevendo o que foi gravado...');
  }
});

ipcMain.on('rec:erro', (e, id, msg) => {
  if (e.sender !== barra?.webContents) return;
  const texto = String(msg).slice(0, 80);
  if (gravando && gravando.id === id) {
    const g = gravando; limparTemporizadoresGravacao(g); atalho.escOff(); atalho.reiniciar();
    const parte = hist.caminhoParte(id);
    const temAudio = fs.existsSync(parte) && fs.statSync(parte).size > 0;
    if (temAudio) {
      // Já havia áudio: guarda e transcreve o que veio em vez de apagar a gravação.
      gravando = null;
      mostrarBarra('transcrevendo', `${texto} Transcrevendo o que foi gravado...`.slice(0, 90));
      encerrarGravacao(g, Date.now() - g.inicio);
      return;
    }
    gravando = null; hist.remover(id); avisarJanela();
  }
  mostrarBarra('erro', texto, 3500);
});

// Cliques nos botões da barrinha (Desfazer, Copiar). Só a própria barrinha pode mandar.
ipcMain.on('barra:acao', (e, nome) => {
  if (e.sender !== barra?.webContents) return;
  segurarMouseAte = Date.now() + 700;
  if (nome === 'desfazer') {
    const d = desfazer; if (!d) return;
    limparDesfazer();
    if (gravando || transcrevendoVivo > 0) { mostrarBarra('erro', 'Espere a gravação ou a transcrição atual terminar.', 2500); return; }
    mostrarBarra('transcrevendo');
    transcreverItem(d.id, true);
  } else if (nome === 'copiar') {
    if (!textoParaCopiar) return;
    clipboard.writeText(textoParaCopiar); textoParaCopiar = '';
    mostrarBarra('ok', 'Copiado. Cole com Ctrl+V.', 1800);
  }
});

// ---------- transcrição e colagem ----------
function fetchDaVez() {
  if (T.semRede?.()) return async () => { if (T.atrasoRedeMs) await dormir(T.atrasoRedeMs); throw new TypeError('rede simulada'); };
  return (...a) => { T.contarChamada?.(); return fetch(...a); };
}

// Cola o texto no programa em foco. Se a colagem falhar de um jeito que dá para perceber, o texto fica na
// área de transferência e a barrinha avisa, com o botão Copiar.
async function colarTexto(texto, { aoColar = () => {} } = {}) {
  try {
    if (T.falhaColagem?.() || T.semFoco?.()) { clipboard.writeText(texto); throw new teclado.ErroColagem('Colagem recusada no teste.'); }
    await teclado.colar(texto, { aoColar: () => { aoColar(); mostrarBarra('ok', 'Pronto', 600); } });
  } catch (e) {
    if (!(e instanceof teclado.ErroColagem)) throw e;
    aoColar();
    textoParaCopiar = texto;
    mostrarBarra('aviso', 'Não consegui colar. O texto está na área de transferência.', 9000, 'copiar');
  }
}

// colar = true: gravação nova ou Desfazer (cola o texto e, se falhar, o item fica Pendente).
// colar = false: "transcrever de novo" pelo histórico (só atualiza a linha; se falhar, mantém o texto e o estado antigos).
async function transcreverItem(id, colar) {
  const item = hist.obter(id);
  if (!item) return { ok: false, erro: 'Item não encontrado.' };
  if (emTranscricao.has(id)) return { ok: false, erro: 'Esse item já está sendo transcrito.' };
  if (gravando && gravando.id === id) return { ok: false, erro: 'Esse item ainda está sendo gravado.' };
  if (!item.audio || !fs.existsSync(hist.caminhoAudio(item.audio))) {
    if (!item.texto) hist.atualizar(id, { estado: 'pendente', erro: 'O áudio já foi apagado.' });
    avisarJanela();
    return { ok: false, erro: 'O áudio já foi apagado.' };
  }
  emTranscricao.add(id);
  let liberado = !colar; if (colar) transcrevendoVivo++;
  const liberar = () => { if (!liberado) { liberado = true; transcrevendoVivo--; } };
  const anterior = { estado: item.estado, texto: item.texto };
  hist.atualizar(id, { estado: 'transcrevendo', erro: '' }); avisarJanela();
  let texto;
  try {
    if (colar && T.semFoco?.()) throw new motor.ErroMotor('teste', 'Teste: janela de teste sem foco. Nada foi enviado.');
    const c = cfg.obter();
    const ext = item.audio.split('.').pop();
    const audio = fs.readFileSync(hist.caminhoAudio(item.audio));
    ({ texto } = await motor.transcrever({
      chave: chaveAtual().valor, audio, nomeArquivo: item.audio, tipo: MIME[ext] || 'audio/webm',
      tempoLimiteMs: motor.tempoLimite(item.duracaoMs || audio.length / 8),   // sem duração (recuperado): estima pelo tamanho
      config: { modelo: c.modelo, auto: c.idiomas.auto, principal: c.idiomas.principal, secundarios: c.idiomas.secundarios, falaLimpa: c.falaLimpa, dicionario: c.dicionario },
      fetchFn: fetchDaVez(),
    }));
  } catch (e) {
    const msg = e instanceof motor.ErroMotor ? e.message : 'Não foi possível transcrever.';
    if (colar) hist.atualizar(id, { estado: 'pendente', erro: msg });
    else if (anterior.texto) hist.atualizar(id, { estado: 'ok', erro: '' });                // o texto bom continua lá
    else if (anterior.estado === 'cancelado') hist.atualizar(id, { estado: 'cancelado', erro: '' });
    else hist.atualizar(id, { estado: 'pendente', erro: msg });
    emTranscricao.delete(id); liberar(); avisarJanela();
    if (colar) mostrarBarra('erro', `${msg} Ficou em Pendentes.`.slice(0, 90), 4000);
    return { ok: false, erro: msg };
  }
  emTranscricao.delete(id);
  if (!texto) {
    liberar();
    if (anterior.texto) { hist.atualizar(id, { estado: 'ok', erro: '' }); avisarJanela(); return { ok: false, erro: 'Não ouvi fala nesse áudio. Mantive o texto anterior.' }; }
    hist.atualizar(id, { estado: 'ok', texto: '', erro: '' }); avisarJanela();
    if (colar) mostrarBarra('erro', 'Não ouvi nenhuma fala', 2200);
    return { ok: true };
  }
  hist.atualizar(id, { estado: 'ok', texto, erro: '' }); avisarJanela();
  if (colar) {
    try { await colarTexto(texto, { aoColar: liberar }); }
    catch (e) { console.error('colar', e.name); mostrarBarra('erro', 'Não consegui colar. O texto está no histórico.', 3500); }
  }
  liberar();
  return { ok: true };
}

// Atalho "colar o último texto": o texto mais recente do histórico.
async function colarUltimo() {
  if (gravando || transcrevendoVivo > 0) { mostrarBarra('erro', 'Espere a gravação ou a transcrição terminar.', 2200); return; }
  const i = hist.listar().find((x) => x.texto);
  if (!i) { mostrarBarra('erro', 'Ainda não há texto para colar.', 2200); return; }
  try { await colarTexto(i.texto); }
  catch (e) { console.error('colar-ultimo', e.name); mostrarBarra('erro', 'Não consegui colar.', 3000); }
}

// ---------- atalho ----------
function desligarAtalhos() {
  if (atalho) { atalho.desregistrar(); atalho = null; }
  if (atalhoUltimo) { atalhoUltimo.desregistrar(); atalhoUltimo = null; }
}

function ligarAtalho() {
  desligarAtalhos();
  erroAtalho = ''; erroUltimo = '';
  const c = cfg.obter();
  const neutralizar = !T.semNeutralizar;
  try {
    atalho = teclado.registrar(c.atalho, {
      iniciar: iniciarGravacao,
      travou: () => { if (gravando) gravando.modo = 'travado'; mostrarBarra('travado'); },
      enviar: () => pararGravacao(),
      cancelar: cancelarGravacao,
    }, { neutralizar });
  } catch (e) {
    erroAtalho = e.message;
    atalho = { escOn() {}, escOff() {}, reiniciar() {}, desregistrar() {} };
  }
  if (c.atalhoUltimo) {
    try { atalhoUltimo = teclado.registrarUltimo(c.atalhoUltimo, colarUltimo, { neutralizar }); }
    catch (e) { erroUltimo = e.message; }
  }
}

// ---------- IPC da janela principal ----------
const idValido = (id) => typeof id === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(id);
const semAcento = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function doJanela(e) { return janela && e.sender === janela.webContents; }
function lidar(canal, fn) {
  ipcMain.handle(canal, (e, ...args) => { if (!doJanela(e)) throw new Error('origem não permitida'); return fn(...args); });
}

function estadoConfig(aviso = '') {
  const k = chaveAtual();
  return { config: cfg.obter(), chave: { tem: !!k.valor, origem: k.origem }, chaveAula: { tem: !!ambienteAula }, erroAtalho, erroUltimo, aviso, cifraDisponivel, versao: app.getVersion() };
}

lidar('config:obter', () => estadoConfig());
lidar('config:salvar', (novo) => {
  const antes = cfg.obter();
  let aviso = '';
  // Trocar o atalho no meio de uma gravação deixaria a gravação presa: recusa e mantém os atalhos de antes.
  if (gravando && novo && (novo.atalho !== antes.atalho || novo.atalhoUltimo !== antes.atalhoUltimo)) {
    novo = { ...novo, atalho: antes.atalho, atalhoUltimo: antes.atalhoUltimo };
    aviso = 'Termine a gravação antes de trocar o atalho.';
  }
  if (novo) novo = { ...novo, pastaAulas: antes.pastaAulas };   // a pasta das notas só muda pelo diálogo (aulas:escolherPasta)
  const depois = cfg.salvar(novo);
  if (depois.atalho !== antes.atalho || depois.atalhoUltimo !== antes.atalhoUltimo) ligarAtalho();
  if (depois.iniciarComWindows !== antes.iniciarComWindows && app.isPackaged && !T.userData) {
    app.setLoginItemSettings({ openAtLogin: depois.iniciarComWindows, args: ['--oculto'] });
  }
  return estadoConfig(aviso);
});
lidar('chave:salvar', async (texto) => {
  if (typeof texto !== 'string' || !/^[\x21-\x7e]{16,200}$/.test(texto.trim())) throw new Error('A chave parece incompleta.');
  await cfg.guardarChave(texto); return estadoConfig();
});
lidar('chave:apagar', () => { cfg.apagarChave(); return estadoConfig(); });
lidar('hist:listar', (busca) => {
  const q = typeof busca === 'string' ? semAcento(busca.trim()) : '';
  return hist.listar().filter((i) => !q || semAcento(i.texto).includes(q));
});
lidar('hist:copiar', (id) => { const i = idValido(id) && hist.obter(id); if (i && i.texto) { clipboard.writeText(i.texto); return true; } return false; });
lidar('hist:audio', (id) => {
  const i = idValido(id) && hist.obter(id);
  return i && i.audio && fs.existsSync(hist.caminhoAudio(i.audio)) ? { dados: fs.readFileSync(hist.caminhoAudio(i.audio)), tipo: MIME[i.audio.split('.').pop()] || 'audio/webm' } : null;
});
lidar('hist:retranscrever', (id) => {
  if (!idValido(id)) return { ok: false, erro: 'Pedido inválido.' };
  if (desfazer && desfazer.id === id) limparDesfazer();
  return transcreverItem(id, false);
});
lidar('hist:apagar', (id) => {
  // Item em gravação ou em transcrição não se apaga: a resposta chegaria a um item que não existe mais.
  if (!idValido(id) || (gravando && gravando.id === id) || emTranscricao.has(id)) return false;
  if (desfazer && desfazer.id === id) limparDesfazer();
  hist.remover(id); avisarJanela(); return true;
});
// Durante a captura de um novo atalho, os atalhos atuais ficam soltos para não disparar uma gravação.
// Em plena gravação, recusa (devolve false).
lidar('atalho:pausar', () => { if (gravando) return false; desligarAtalhos(); return true; });
lidar('atalho:retomar', () => { if (!gravando) ligarAtalho(); return true; });
lidar('hist:tentarTodos', async () => {
  for (const i of hist.listar().filter((x) => x.estado === 'pendente' && x.audio).reverse()) await transcreverItem(i.id, false);
  return true;
});

// ---------- aulas (gravar o som do computador e transcrever) ----------
// Estado da aula é separado do ditado (gravando, transcrevendo): as duas coisas andam juntas, sem limite de 20 min.
const SILENCIO_MAX_MS = T.aulaSilencioMs || 20 * 60 * 1000;   // sem som por 20 min seguidos: encerra e transcreve
const TETO_AULA_MS = T.aulaTetoMs || 5 * 3600 * 1000;
const SOM_RECENTE_MS = 3000;
let gravadorAula = null;                  // janela oculta que captura o som
let aulaAtiva = null;                     // a aula que está sendo gravada (só uma por vez)
let inicioAulaPendente = null;            // { id, expira }: o único momento em que o pedido de captura é atendido
let encerrandoAula = false;
const emTranscricaoAula = new Set();
const doGravador = (e) => !!gravadorAula && !gravadorAula.isDestroyed() && e.sender === gravadorAula.webContents;
function avisarAulas() { if (janela && !janela.isDestroyed()) janela.webContents.send('aulas:mudou'); }

// Só a janela gravadora, e só enquanto há um início pendente, recebe o som do sistema. Qualquer outro pedido é negado.
function ligarCapturaDeAula() {
  session.defaultSession.setDisplayMediaRequestHandler(async (pedido, responder) => {
    const p = inicioAulaPendente;
    let origem = null;
    try { origem = pedido.frame ? webContents.fromFrame(pedido.frame) : null; } catch {}
    if (!p || Date.now() > p.expira || !gravadorAula || gravadorAula.isDestroyed() || origem !== gravadorAula.webContents || !pedido.audioRequested) return responder(null);
    inicioAulaPendente = null;   // vale uma vez só
    try {
      const telas = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      if (!telas.length) return responder(null);
      responder({ video: telas[0], audio: 'loopback' });
    } catch { responder(null); }
  });
}

async function criarGravadorAula() {
  const w = criarJanelaWeb({ width: 200, height: 120, show: false, skipTaskbar: true, title: 'MarcType - gravador de aula' }, 'gravador-aula.html');
  w.webContents.on('render-process-gone', () => { if (aulaAtiva && gravadorAula === w) pararAula('A captura parou de repente. Transcrevi o que já tinha sido gravado.'); });
  await new Promise((ok, falha) => { w.webContents.once('did-finish-load', ok); w.webContents.once('did-fail-load', () => falha(new Error('gravador'))); });
  return w;
}
function fecharGravadorAula() { const w = gravadorAula; gravadorAula = null; if (w && !w.isDestroyed()) w.destroy(); }

// Abre uma parte (um arquivo .part novo) e liga a captura. getDisplayMedia só funciona com gesto: executeJavaScript(..., true).
async function iniciarParte(a) {
  const n = aulas.abrirParte(a.id, Date.now() - a.inicio);
  a.parte = n; a.seqRecebido = 0; a.somNaParte = false;
  a.parteAberta = true; a.parteInicio = Date.now();   // antes de ligar: nenhum pedaço pode chegar com a parte fechada
  inicioAulaPendente = { id: a.id, expira: Date.now() + 10000 };
  let r;
  try { r = await gravadorAula.webContents.executeJavaScript(`window.aulaIniciar(${JSON.stringify(a.id)}, ${n})`, true); }
  catch { r = null; }
  inicioAulaPendente = null;
  if (!r || !r.ok) { a.parteAberta = false; console.error('aula: captura recusada:', (r && r.erro) || 'sem resposta'); aulas.fecharParte(a.id, n); return { ok: false, erro: (r && r.erro) || 'Não consegui capturar o som do computador.' }; }
  a.parteInicio = Date.now();
  return { ok: true, contexto: r.contexto };
}

// Para a captura da parte atual, espera os últimos pedaços chegarem e fecha o arquivo.
async function fecharParteAtual(a) {
  let r = null;
  if (gravadorAula && !gravadorAula.isDestroyed() && !gravadorAula.webContents.isCrashed()) {
    try { r = await gravadorAula.webContents.executeJavaScript('window.aulaParar()'); } catch {}
  }
  if (r && Number.isFinite(r.pedacos)) for (let t = 0; t < 5000 && a.seqRecebido < r.pedacos; t += 50) await dormir(50);
  a.parteAberta = false;
  aulas.fecharParte(a.id, a.parte, { duracaoMs: r && Number.isFinite(r.duracaoMs) ? r.duracaoMs : Date.now() - a.parteInicio, som: !!((r && r.som) || a.somNaParte) });
}

function liberarAula(a) {
  clearInterval(a.vigia);
  if (a.bloqueador != null) { try { powerSaveBlocker.stop(a.bloqueador); } catch {} a.bloqueador = null; }
  if (aulaAtiva === a) aulaAtiva = null;
  fecharGravadorAula(); atualizarBandeja();
}

async function iniciarAula(titulo, idioma) {
  if (aulaAtiva) return { ok: false, erro: 'Já existe uma aula sendo gravada.' };
  if (saindo) return { ok: false, erro: 'O MarcType está fechando.' };
  const lingua = motorAula.IDIOMAS[idioma] ? idioma : cfg.obter().idiomaAula;
  const item = aulas.criar({ titulo: au.limparTitulo(titulo), idioma: lingua });
  const a = { id: item.id, inicio: Date.now(), parte: 0, seqRecebido: 0, parteAberta: false, parando: false, iniciando: true, trocando: null,
    ultimoSomEm: Date.now(), somNaParte: false, somTotal: false, nivel: 0, bloqueador: null, vigia: null };
  aulaAtiva = a;
  a.bloqueador = powerSaveBlocker.start('prevent-app-suspension');
  try {
    gravadorAula = await criarGravadorAula();
    const r = await iniciarParte(a);
    if (!r.ok) throw new Error(r.erro);
  } catch (e) {
    liberarAula(a); aulas.remover(item.id); avisarAulas();
    return { ok: false, erro: e.message === 'gravador' ? 'Não consegui preparar a gravação.' : e.message };
  }
  a.iniciando = false;
  a.vigia = setInterval(() => vigiarAula(a), 1000);
  atualizarBandeja(); avisarAulas();
  return { ok: true, id: a.id };
}

// A cada segundo: dica da bandeja, teto de 5 h e silêncio de 20 min.
function vigiarAula(a) {
  if (aulaAtiva !== a || a.parando) return;
  atualizarDica();   // só a dica: refazer o menu a cada segundo fecharia o menu aberto
  if (Date.now() - a.inicio >= TETO_AULA_MS) pararAula(`Chegou ao limite de ${rotuloTempo(TETO_AULA_MS)}.`);
  else if (Date.now() - a.ultimoSomEm >= SILENCIO_MAX_MS) pararAula(`Sem som por ${rotuloTempo(SILENCIO_MAX_MS)}: encerrei a aula sozinho.`);
}

// Troca de saída de áudio (fone plugado): fecha a parte atual e abre outra, na mesma aula. Se não reabrir, encerra e transcreve o que houver.
async function trocarParte(a) {
  if (aulaAtiva !== a || a.parando || a.trocando || a.iniciando) return;
  a.trocando = (async () => {
    await fecharParteAtual(a);
    // Até uns 30 s insistindo. Da segunda tentativa em diante, com uma janela gravadora nova: a antiga pode ter ficado presa.
    for (let t = 0; t < 12; t++) {
      if (a.parando) return 'cancelado';
      await dormir(t ? 2500 : 300);
      if (a.parando) return 'cancelado';
      try {
        if (t) { fecharGravadorAula(); gravadorAula = await criarGravadorAula(); }
        if ((await iniciarParte(a)).ok) return 'ok';
      } catch (e) { console.error('aula: reabrir', e.code || e.name); }
    }
    return 'falhou';
  })();
  const r = await a.trocando; a.trocando = null;
  if (r === 'ok') { aulas.atualizar(a.id, { aviso: 'A saída de áudio mudou durante a aula. A gravação continuou em outra parte.' }); avisarAulas(); }
  else if (r === 'falhou') pararAula('Não consegui reabrir a captura depois da troca de áudio. Transcrevi o que foi gravado.');
}

// Fecha o que está aberto e deixa a aula pronta para transcrever (ou Pendente, se não houve som).
async function pararAula(motivo = '') {
  const a = aulaAtiva;
  if (!a || a.parando || a.iniciando) return false;
  a.parando = true; clearInterval(a.vigia);
  if (motivo) mostrarBarra('aviso', 'A gravação da aula parou. Veja a aba Aulas.', 9000);   // encerrou sozinha: avisa na tela
  if (a.trocando) await a.trocando;
  if (a.parteAberta) await fecharParteAtual(a);
  const item = aulas.obter(a.id);
  const { totalSeg } = au.linhaDoTempo(item.partes);
  const temSom = item.partes.some((p) => p.som !== false);
  liberarAula(a);
  if (!item.partes.length) { aulas.remover(a.id); avisarAulas(); return true; }
  aulas.atualizar(a.id, { duracaoMs: Math.round(totalSeg * 1000), aviso: motivo || item.aviso });
  if (!temSom) aulas.atualizar(a.id, { estado: 'pendente', semSom: true, erro: 'Não chegou nenhum som do computador durante essa aula, então não enviei nada para transcrever.' });
  else aulas.atualizar(a.id, { estado: 'transcrevendo', erro: '' });
  avisarAulas();
  if (temSom) transcreverAula(a.id);
  return true;
}

// Sair do app no meio da aula: fecha o arquivo com segurança. Na próxima abertura ela aparece como Pendente.
async function sairComAula() {
  const a = aulaAtiva;
  try {
    if (a) {
      a.parando = true; clearInterval(a.vigia);
      await Promise.race([(async () => { if (a.trocando) await a.trocando; if (a.parteAberta) await fecharParteAtual(a); })(), dormir(8000)]);
      const item = aulas.obter(a.id);
      if (item) {
        const { totalSeg } = au.linhaDoTempo(item.partes);
        aulas.atualizar(a.id, { estado: 'pendente', duracaoMs: Math.round(totalSeg * 1000), erro: 'O app foi fechado durante a gravação. Use "Tentar de novo" para transcrever a aula.' });
      }
      liberarAula(a);
    }
  } catch (e) { console.error('sair-aula', e.code || e.name); }
  app.quit();
}

ipcMain.on('aula:pedaco', (e, id, parte, seq, dados) => {
  const a = aulaAtiva;
  if (!doGravador(e) || !a || a.id !== id || a.parte !== parte || !a.parteAberta || !(dados instanceof Uint8Array)) return;
  if (seq !== a.seqRecebido) { console.error('aula: pedaço fora de ordem'); return; }
  try { fs.appendFileSync(aulas.caminhoParteAberta(id, parte), dados); a.seqRecebido++; }
  catch (err) { console.error('aula:pedaco', err.code || err.name); pararAula('O disco não aceitou mais áudio. Transcrevi o que foi gravado.'); }
});
ipcMain.on('aula:nivel', (e, id, parte, nivel, som) => {
  const a = aulaAtiva;
  if (!doGravador(e) || !a || a.id !== id || a.parte !== parte) return;
  a.nivel = Number(nivel) || 0;
  if (som) { a.ultimoSomEm = Date.now(); a.somNaParte = true; a.somTotal = true; }
  if (janela && !janela.isDestroyed() && janela.isVisible()) {
    janela.webContents.send('aulas:nivel', { id, inicio: a.inicio, nivel: a.nivel, som: Date.now() - a.ultimoSomEm < SOM_RECENTE_MS, semSomMs: Date.now() - a.ultimoSomEm, somTotal: a.somTotal });
  }
});
ipcMain.on('aula:saida', (e, id, parte, motivo) => {
  const a = aulaAtiva;
  if (!doGravador(e) || !a || a.id !== id || a.parte !== parte) return;
  T.log?.(`aula saida ${motivo}`);
  trocarParte(a);
});

// ---------- aulas: transcrição e nota ----------
async function transcreverAula(id) {
  const item = aulas.obter(id);
  if (!item) return { ok: false, erro: 'Aula não encontrada.' };
  if (emTranscricaoAula.has(id)) return { ok: false, erro: 'Essa aula já está sendo transcrita.' };
  if (aulaAtiva && aulaAtiva.id === id) return { ok: false, erro: 'Essa aula ainda está sendo gravada.' };
  const semTexto = (p) => !Array.isArray(p.texto);
  if (!item.partes.some((p) => !semTexto(p) || (p.som !== false && p.arquivo))) {
    aulas.atualizar(id, { estado: 'pendente', semSom: true, erro: 'Não chegou nenhum som do computador durante essa aula, então não enviei nada para transcrever.' }); avisarAulas();
    return { ok: false, erro: 'Aula sem som.' };
  }
  emTranscricaoAula.add(id);
  aulas.atualizar(id, { estado: 'transcrevendo', erro: '' }); avisarAulas();
  try {
    const c = cfg.obter();
    for (const p of item.partes) {
      if (!semTexto(p) || p.som === false) continue;
      const arq = p.arquivo && aulas.caminhoAudio(p.arquivo);
      if (!arq || !fs.existsSync(arq)) throw new motor.ErroMotor('local', 'O áudio dessa aula já foi apagado.');
      const audio = fs.readFileSync(arq);
      const r = await motorAula.transcrever({ chave: await chaveAula(), audio, idioma: item.idioma, dicionario: c.dicionario,
        tempoLimiteMs: motorAula.tempoLimite(p.duracaoMs, audio.length), fetchFn: fetchDaVez() });
      aulas.atualizarParte(id, p.n, { texto: r.paragrafos, duracaoSeg: r.duracaoSeg });   // guardado: nova tentativa não paga de novo
    }
    const partes = aulas.obter(id).partes;
    const { paragrafos, totalSeg } = au.juntarParagrafos(partes);
    if (!paragrafos.length) {
      for (const p of partes) if (p.som !== false) aulas.atualizarParte(id, p.n, { texto: null });   // nova tentativa envia de novo
      aulas.atualizar(id, { estado: 'pendente', erro: 'Não ouvi fala nessa aula. Confira se o vídeo estava tocando e use "Tentar de novo".' });
      return { ok: false, erro: 'Sem fala.' };
    }
    const data = new Date(item.criadoEm);
    const t = au.titulos(item.titulo, data, c.pastaAulas);
    let caminho;
    try { caminho = au.gravarNotaNova(c.pastaAulas, t.nome, au.montarNota({ titulo: t.h1, data, totalSeg, paragrafos })); }
    catch (e) {
      const msg = e instanceof au.ErroNota ? e.message : 'Não consegui salvar a nota.';
      aulas.atualizar(id, { estado: 'pendente', erro: `${msg} O texto está guardado no MarcType: depois de resolver, use "Tentar de novo" para salvar a nota (não paga a transcrição de novo).` });
      return { ok: false, erro: msg };
    }
    aulas.atualizar(id, { estado: 'pronta', erro: '', nota: caminho, duracaoMs: Math.round(totalSeg * 1000), partes: partes.map((p) => ({ ...p, texto: undefined })) });
    return { ok: true };
  } catch (e) {
    if (e instanceof motor.ErroMotor && e.tipo === 'chave') ambienteAula = '';   // relê a variável na próxima vez
    const msg = e instanceof motor.ErroMotor ? e.message : 'Não foi possível transcrever.';
    aulas.atualizar(id, { estado: 'pendente', erro: msg });
    return { ok: false, erro: msg };
  } finally { emTranscricaoAula.delete(id); avisarAulas(); }
}

const resumoAula = (i) => ({
  id: i.id, criadoEm: i.criadoEm, titulo: i.titulo, estado: i.estado, erro: i.erro, aviso: i.aviso, duracaoMs: i.duracaoMs, idioma: i.idioma,
  semSom: !!i.semSom, partes: i.partes.length, temAudio: i.partes.some((p) => p.arquivo && fs.existsSync(aulas.caminhoAudio(p.arquivo))),
  nota: i.nota ? path.basename(i.nota) : '', temNota: !!i.nota && fs.existsSync(i.nota),
});

lidar('aulas:estado', async () => ({
  temChave: !!(await chaveAula()), pasta: cfg.obter().pastaAulas, idiomas: motorAula.IDIOMAS,
  ativa: aulaAtiva && !aulaAtiva.iniciando ? { id: aulaAtiva.id, inicio: aulaAtiva.inicio } : null,
}));
lidar('aulas:listar', () => aulas.listar().map(resumoAula));
lidar('aulas:iniciar', (titulo, idioma) => iniciarAula(typeof titulo === 'string' ? titulo : '', typeof idioma === 'string' ? idioma : ''));
lidar('aulas:parar', async () => { await pararAula(); return true; });
lidar('aulas:transcrever', (id) => {
  const i = idValido(id) && aulas.obter(id);
  if (!i || i.estado !== 'pendente') return { ok: false, erro: 'Essa aula não está pendente.' };
  return transcreverAula(id);
});
lidar('aulas:apagar', (id) => {
  if (!idValido(id) || (aulaAtiva && aulaAtiva.id === id) || emTranscricaoAula.has(id)) return false;
  const ok = aulas.remover(id); avisarAulas(); return ok;
});
lidar('aulas:abrirNota', async (id) => {
  const i = idValido(id) && aulas.obter(id);
  if (!i || !i.nota || !i.nota.toLowerCase().endsWith('.md') || !fs.existsSync(i.nota)) return { ok: false, erro: 'A nota não está mais nesse lugar.' };
  const erro = await shell.openPath(i.nota);
  return erro ? { ok: false, erro: 'O Windows não conseguiu abrir a nota.' } : { ok: true };
});
lidar('aulas:escolherPasta', async () => {
  let escolhida = T.pastaDialogo || '';
  if (!escolhida) {
    const atual = cfg.obter().pastaAulas;
    const r = await dialog.showOpenDialog(janela, { title: 'Pasta das notas de aula', properties: ['openDirectory'], defaultPath: fs.existsSync(atual) ? atual : undefined });
    if (r.canceled || !r.filePaths[0]) return estadoConfig();
    escolhida = r.filePaths[0];
  }
  cfg.salvar({ ...cfg.obter(), pastaAulas: escolhida });
  return estadoConfig();
});

// ---------- partida ----------
function criarBandeja() {
  bandeja = new Tray(nativeImage.createFromPath(path.join(assets, 'bandeja.png')));
  bandeja.on('click', () => { janela.show(); janela.focus(); });
  atualizarBandeja();
}
function atualizarDica() {
  if (!bandeja || bandeja.isDestroyed()) return;
  const a = aulaAtiva;
  bandeja.setToolTip(a ? `MarcType: gravando aula (${au.formatarDuracao((Date.now() - a.inicio) / 1000)})` : `MarcType: segure ${cfg.obter().atalho} e fale`);
}
// Menu e dica da bandeja. Durante uma aula mostram que está gravando e oferecem parar.
function atualizarBandeja() {
  if (!bandeja || bandeja.isDestroyed()) return;
  const abrir = () => { janela.show(); janela.focus(); };
  const a = aulaAtiva;
  const aula = a && !a.parando
    ? { label: 'Parar aula e transcrever', click: () => pararAula() }
    : { label: 'Gravar aula', enabled: !a, click: () => iniciarAula('', cfg.obter().idiomaAula).then((r) => { if (!r.ok && janela) { janela.show(); avisarAulas(); } }) };
  atualizarDica();
  bandeja.setContextMenu(Menu.buildFromTemplate([{ label: 'Abrir o MarcType', click: abrir }, aula, { type: 'separator' }, { label: 'Sair', click: () => { saindo = true; app.quit(); } }]));
}

app.on('second-instance', () => { if (janela) { janela.show(); janela.focus(); } });
app.on('window-all-closed', () => {});
app.on('before-quit', (e) => {
  saindo = true;
  // Aula em andamento: fecha o arquivo de áudio com segurança antes de sair.
  if (aulaAtiva && !encerrandoAula) { e.preventDefault(); encerrandoAula = true; sairComAula(); }
});
app.on('will-quit', () => teclado.parar());

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  nativeTheme.themeSource = T.tema || 'system';
  const dentro = (wc) => wc.getURL().startsWith('file://');
  // Captura do som do sistema (aulas): só a janela gravadora, só durante um início pendente.
  const capturaDeAula = (wc) => !!inicioAulaPendente && !!gravadorAula && !gravadorAula.isDestroyed() && wc === gravadorAula.webContents;
  session.defaultSession.setPermissionRequestHandler((wc, permissao, cb, detalhes) =>
    cb(permissao === 'display-capture' ? capturaDeAula(wc) : permissao === 'media' && dentro(wc) && (detalhes.mediaTypes || []).every((t) => t === 'audio')));
  session.defaultSession.setPermissionCheckHandler((wc, permissao) => permissao === 'display-capture' ? capturaDeAula(wc) : permissao === 'media' && !!wc && dentro(wc));

  const cifra = { disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
    cifrar: async (t) => (await safeStorage.encryptStringAsync(t)).toString('base64'),
    decifrar: async (b) => (await safeStorage.decryptStringAsync(Buffer.from(b, 'base64'))).result };
  cfg = configuracao.abrir(app.getPath('userData'), cifra);
  await cfg.iniciar();
  hist = historico.abrir(app.getPath('userData'));
  hist.recuperar();
  aulas = au.abrir(app.getPath('userData'));
  aulas.recuperar();
  hist.limparAudiosAntigos(cfg.obter().apagarAudiosDias);
  aulas.limparAudiosAntigos(cfg.obter().apagarAudiosDias);
  setInterval(() => {
    if (hist.limparAudiosAntigos(cfg.obter().apagarAudiosDias)) avisarJanela();
    if (aulas.limparAudiosAntigos(cfg.obter().apagarAudiosDias)) avisarAulas();
  }, 6 * 3600 * 1000);
  ambiente = await lerChaveDoAmbiente('ELEVENLABS_API_KEY');
  ambienteAula = await lerChaveDoAmbiente('DEEPGRAM_API_KEY');
  cifraDisponivel = await safeStorage.isAsyncEncryptionAvailable();
  // "Abrir com o Windows" ligado: confirma o registro a cada abertura (o caminho do programa pode ter mudado). Abre só na bandeja.
  if (app.isPackaged && !T.userData && cfg.obter().iniciarComWindows) app.setLoginItemSettings({ openAtLogin: true, args: ['--oculto'] });

  ligarCapturaDeAula();
  criarJanela(); criarBarra(); criarBandeja();
  ligarAtalho();
  if (T.autoteste) { try { require('./autoteste').ligar(T.autoteste, { janela: () => janela, barra: () => barra, gravador: () => gravadorAula }); } catch (e) { console.error('autoteste', e.code || e.name); } }
});
