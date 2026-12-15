// Teste de ponta a ponta do app (aberto de verdade), com janela de teste própria e microfone falso do Chromium.
// Roda o PACOTE DE TESTE (npm run dist:teste), que tem os ganchos que o instalador não tem.
// Uso: node prova/e2e.js [etapas]      (MARCTYPE_EXE=caminho do .exe troca o pacote)
//
// Regras de convivência (o computador está em uso por outra pessoa):
//  - teclas só são enviadas quando a janela de teste está em foco; se perder o foco, espera e tenta de novo (sem afrouxar nada);
//  - a área de transferência da pessoa é guardada no começo e devolvida no fim;
//  - nada de abrir ou mandar teclas a programas dela; processos encerrados só pela árvore de PIDs que este teste abriu;
//  - no máximo 10 chamadas reais à API (contadas em arquivo; a chave nunca é impressa nem gravada).
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const raiz = path.resolve(__dirname, '..');
const BASE_TMP = path.join(raiz, '.cache', 'tmp'); fs.mkdirSync(BASE_TMP, { recursive: true });
const exe = process.env.MARCTYPE_EXE || path.join(raiz, '.cache', 'pacote-teste', 'win-unpacked', 'MarcType.exe');
const amostras = path.join(raiz, '.cache', 'amostras');
const telas = path.join(raiz, '.cache', 'telas'); fs.mkdirSync(telas, { recursive: true });
const tmp = fs.mkdtempSync(path.join(BASE_TMP, 'marctype-e2e-'));
const foco = path.join(tmp, 'foco.txt'); const semRede = path.join(tmp, 'sem-rede.flag'); const falhaColagem = path.join(tmp, 'falha-colagem.flag');
const contagem = path.join(tmp, 'chamadas-api.txt'); fs.writeFileSync(contagem, '');
const areaDoUsuario = path.join(tmp, 'area-do-usuario');
const LIMITE_CHAMADAS = Number(process.env.MARCTYPE_E2E_LIMITE) || 10;
const etapas = process.argv.slice(2);
const quer = (e) => !etapas.length || etapas.includes(e);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const resultados = []; const tentativas = {};
const chamadas = () => fs.readFileSync(contagem, 'utf8').split('\n').filter(Boolean).length;
const ok = (nome, passou, detalhe = '') => { resultados.push({ nome, passou }); console.log(`${passou ? 'PASSOU' : 'FALHOU'}  ${nome}${detalhe ? '  -> ' + detalhe : ''}`); };
const envBase = { ...process.env, TEMP: BASE_TMP, TMP: BASE_TMP };
let contadorCmd = 0, contadorPlano = 0, seqDados = 0;
const processos = new Set();
let app = null;   // o app da etapa em andamento (as tentativas que falham reiniciam este app)

// ---------- área de transferência de quem usa o computador ----------
const psArea = (acao, extra = []) => execFileSync('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'area-do-usuario.ps1'), '-Acao', acao, '-Pasta', areaDoUsuario, ...extra], { encoding: 'utf8', env: envBase }).trim();
let areaGuardada = false; const textosDoTeste = new Set(['AREA-ORIGINAL-DO-TESTE', 'OUTRO-PROGRAMA']);
function devolverArea() {
  if (!areaGuardada) return; areaGuardada = false;
  try { console.log('área de transferência:', psArea('devolver', ['-Aceitar', [...textosDoTeste].join('|')])); } catch (e) { console.log('ERRO ao devolver a área de transferência:', e.message); }
}
process.on('exit', () => { try { for (const p of processos) execFileSync('taskkill', ['/PID', String(p), '/T', '/F'], { stdio: 'ignore' }); } catch {} });

// ---------- o app ----------
class App {
  constructor(wav, op = {}) { this.wav = wav; this.op = op; this.dados = op.dados || path.join(tmp, `dados-${++seqDados}`); this.comandos = path.join(tmp, `cmd-${seqDados}-${Date.now()}`); fs.mkdirSync(this.comandos, { recursive: true }); }
  semear(config = {}) { fs.mkdirSync(this.dados, { recursive: true }); const arq = path.join(this.dados, 'config.json'); const atual = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, 'utf8')) : {}; fs.writeFileSync(arq, JSON.stringify({ somInicio: false, ...atual, ...config })); }
  iniciar() {
    if (!fs.existsSync(path.join(this.dados, 'config.json'))) this.semear();   // por padrão o som de início fica desligado no teste
    const falso = this.op.semFalso ? [] : ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${this.wav}${this.op.loop ? '' : '%noloop'}`];   // semFalso: som do sistema real, sem microfone falso
    const args = [...(/electron\.exe$/i.test(exe) ? [raiz] : []), ...falso, ...(this.op.args || [])];
    const env = { ...envBase, MARCTYPE_USERDATA: this.dados, MARCTYPE_AUTOTESTE: this.comandos, MARCTYPE_TESTE_FOCO: foco, MARCTYPE_TESTE_SEM_REDE: semRede, MARCTYPE_TESTE_FALHA_COLAGEM: falhaColagem, MARCTYPE_TESTE_CONTAGEM: contagem, MARCTYPE_TESTE_LOG: path.join(tmp, 'log-app.txt'), ...(this.op.env || {}) };
    if (!this.op.quente) env.MARCTYPE_TESTE_SEM_QUENTE = '1';
    if (this.op.semNeutralizar) env.MARCTYPE_TESTE_SEM_NEUTRALIZAR = '1';
    const erro = this.op.stderr ? fs.openSync(this.op.stderr, 'w') : 'ignore';
    this.proc = spawn(exe, args, { stdio: ['ignore', 'ignore', erro], env, cwd: raiz });
    processos.add(this.proc.pid);
  }
  async cmd(obj, limite = 30000) {
    const n = ++contadorCmd; const res = path.join(this.comandos, `res-${n}.json`);
    fs.writeFileSync(path.join(this.comandos, `cmd-${n}.json.tmp`), JSON.stringify(obj)); fs.renameSync(path.join(this.comandos, `cmd-${n}.json.tmp`), path.join(this.comandos, `cmd-${n}.json`));
    for (let t = 0; t < limite; t += 100) { if (fs.existsSync(res)) { const r = JSON.parse(fs.readFileSync(res, 'utf8')); fs.unlinkSync(res); return r; } await esperar(100); }
    throw new Error('sem resposta: ' + obj.op);
  }
  async js(codigo, janela = 'principal', limite = 30000) { const r = await this.cmd({ op: 'js', janela, codigo }, limite); if (!r.ok) throw new Error(r.erro); return r.valor; }
  async aguardarPronto() { for (let i = 0; i < 30; i++) { try { if (await this.js('typeof window.marctype === "object" && document.readyState === "complete"', 'principal', 3000)) return; } catch {} await esperar(500); } throw new Error('app não abriu'); }
  async captura(janela, nome) { return this.cmd({ op: 'captura', janela, arquivo: path.join(telas, nome) }); }
  historico() { return this.js('window.marctype.listar("")').then((h) => { for (const i of h) if (i.texto && i.texto.length < 400) textosDoTeste.add(i.texto); return h; }); }   // o que o app deixa na área ao falhar a colagem é do teste
  barra() { return this.js(`(() => { const a = document.getElementById('acao'); return document.getElementById('pilula').dataset.estado + '|' + document.getElementById('texto').textContent + '|' + (a.hidden ? '' : a.textContent); })()`, 'barra', 4000); }
  vivo() { return this.proc.exitCode === null; }
  matar() { try { execFileSync('taskkill', ['/PID', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} processos.delete(this.proc.pid); }
  async reiniciar() { this.matar(); await esperar(1500); this.iniciar(); await this.aguardarPronto(); }
  async limparHistorico() { await this.js(`(async () => { for (const i of await window.marctype.listar('')) await window.marctype.apagar(i.id); return true; })()`); }
}

// ---------- janela de teste (PowerShell) ----------
const toque = (t) => [{ t, a: 'alt-baixo' }, { t: t + 40, a: 'um-baixo' }, { t: t + 140, a: 'um-cima' }, { t: t + 200, a: 'alt-cima' }];
const segurar = (t, ms) => [{ t, a: 'alt-baixo' }, { t: t + 40, a: 'um-baixo' }, { t: t + 140, a: 'um-baixo' }, { t: t + 240, a: 'um-baixo' }, { t: t + ms, a: 'um-cima' }, { t: t + ms + 60, a: 'alt-cima' }];
const ultimoTexto = (t) => [{ t, a: 'alt-baixo' }, { t: t + 30, a: 'shift-baixo' }, { t: t + 70, a: 'um-baixo' }, { t: t + 170, a: 'um-cima' }, { t: t + 230, a: 'shift-cima' }, { t: t + 260, a: 'alt-cima' }];
const esc = (t) => [{ t, a: 'esc' }];
const clicar = (t) => [{ t, a: 'clicar' }];
const fim = (t) => [{ t, a: 'fim' }];

function janelaTeste(plano, { espera = 2500, alvo = '' } = {}) {
  const saida = path.join(tmp, `saida-${Date.now()}-${++contadorPlano}.json`); const arqPlano = path.join(tmp, `plano-${contadorPlano}.json`);
  fs.writeFileSync(arqPlano, JSON.stringify(plano.flat().sort((a, b) => a.t - b.t)));
  return new Promise((res) => {
    const p = spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'janela-teste.ps1'), '-Saida', saida, '-FocoArq', foco, '-Plano', arqPlano, '-Espera', String(espera), ...(alvo ? ['-AlvoArq', alvo] : [])], { stdio: 'ignore', env: envBase, cwd: raiz });
    processos.add(p.pid);
    p.on('exit', () => { processos.delete(p.pid); res(fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8').replace(/^﻿/, '')) : { erro: 'sem saída', abortou: 'sem-saida' }); });
  });
}
// Roda um passo que depende da janela de teste em foco. Se a janela perder o foco, espera e repete o passo inteiro do zero.
async function comTentativas(nome, rodar, max = 4) {
  for (let t = 1; t <= max; t++) {
    tentativas[nome] = t;
    const r = await rodar(t);
    if (r && !/sem-foco|sem-saida/.test(r.abortou || '')) return r;
    console.log(`  [${nome}] tentativa ${t}/${max}: ${r ? r.abortou : 'sem resultado'}; espero 6 s e repito`);
    await esperar(6000);
    if (app && app.vivo()) await app.reiniciar();   // a tentativa que falhou pode ter deixado gravação em andamento: recomeça o app limpo
  }
  return null;
}
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; ' + cmd], { encoding: 'utf8', env: envBase }).trim();
const lerArea = () => ps('Get-Clipboard');
const escreverArea = (t) => { textosDoTeste.add(t); ps(`Set-Clipboard -Value '${t}'`); };

// Vigia o histórico e a barrinha enquanto algo roda.
// O histórico é lido direto do arquivo, a cada 25 ms: um estado que dura 300 ms não escapa.
async function aposJanela(ms) {   // espera a janela de teste ganhar foco (o roteiro dela começa aí) e mais ms
  const lim = Date.now() + 70000;
  while (Date.now() < lim) { try { if (fs.readFileSync(foco, 'utf8') === '1') break; } catch {} await esperar(100); }
  await esperar(ms);
}
function vigiar(app) {
  const o = { gravando: false, itensMax: 0, barra: [], parar: false, t0: Date.now() };
  const arq = path.join(app.dados, 'historico.json');
  (async () => { while (!o.parar) { try { const it = JSON.parse(fs.readFileSync(arq, 'utf8')).itens; o.itensMax = Math.max(o.itensMax, it.length); if (it.some((x) => x.estado === 'gravando')) o.gravando = true; } catch {} await esperar(25); } })();
  (async () => { let ult = ''; while (!o.parar) { try { const b = await app.barra(); if (b !== ult) { ult = b; o.barra.push({ ms: Date.now() - o.t0, b }); } } catch {} await esperar(150); } })();
  return o;
}
// Espera a barrinha mostrar um estado, e então captura a tela e/ou escreve o alvo do clique.
async function quandoBarra(app, regex, { captura = '', alvo = '', limite = 25000 } = {}) {
  const fimT = Date.now() + limite;
  while (Date.now() < fimT) {
    try {
      const b = await app.barra();
      if (regex.test(b)) {
        await esperar(250);
        if (captura) await app.captura('barra', captura);
        if (alvo) { const r = await app.cmd({ op: 'botao', janela: 'barra', seletor: '#acao' }); if (r.ok) fs.writeFileSync(alvo, JSON.stringify({ x: r.x, y: r.y, pid: r.pid })); }
        return b;
      }
    } catch {}
    await esperar(150);
  }
  return null;
}
async function aguardarEstado(app, id, estado, ms = 40000) {
  for (let t = 0; t < ms; t += 500) { const i = (await app.historico()).find((x) => x.id === id); if (i && i.estado === estado) return i; await esperar(500); }
  return null;
}
function semearItem(dados, item, wav) {
  fs.mkdirSync(path.join(dados, 'audio'), { recursive: true });
  const arq = path.join(dados, 'historico.json');
  const atual = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, 'utf8')).itens : [];
  if (wav) fs.copyFileSync(path.join(amostras, wav), path.join(dados, 'audio', item.audio));
  atual.push({ criadoEm: new Date().toISOString(), duracaoMs: 5800, estado: 'ok', texto: '', erro: '', ...item });
  fs.writeFileSync(arq, JSON.stringify({ versao: 1, itens: atual }));
}
function gerarSilencio(arq, segundos) {
  const n = 16000 * 2 * segundos; const cab = Buffer.alloc(44);
  cab.write('RIFF', 0); cab.writeUInt32LE(36 + n, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16); cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22);
  cab.writeUInt32LE(16000, 24); cab.writeUInt32LE(32000, 28); cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(n, 40);
  fs.writeFileSync(arq, Buffer.concat([cab, Buffer.alloc(n)]));
}
const semCamadas = (txt) => String(txt || '').trim();
const reAlvo = () => path.join(tmp, `alvo-${++contadorPlano}.json`);
const orcamento = (n = 1) => chamadas() + n <= LIMITE_CHAMADAS;

(async () => {
  try {
    console.log(`Pacote: ${exe}`);
    console.log('Área de transferência guardada:', psArea('guardar')); areaGuardada = true;
    gerarSilencio(path.join(amostras, 'silencio.wav'), 8);

    // ---------- 0: --oculto (nenhuma chamada) ----------
    if (quer('oculto')) {
      app = new App(path.join(amostras, 'curto.wav'), { args: ['--oculto'] }); app.iniciar(); await app.aguardarPronto(); await esperar(2500);
      const visivel = (await app.cmd({ op: 'visivel', janela: 'principal' })).valor; const barraVisivel = (await app.cmd({ op: 'visivel', janela: 'barra' })).valor;
      let temJanela = 'n/d';
      try { temJanela = ps(`(Get-Process -Id ${app.proc.pid}).MainWindowHandle`); } catch {}
      ok('O1 aberto com --oculto: a janela principal e a barrinha não aparecem, o app fica vivo na bandeja', app.vivo() && visivel === false && barraVisivel === false && (temJanela === '0' || temJanela === 'n/d'), `principal=${visivel} barra=${barraVisivel} MainWindowHandle=${temJanela}`);
      const segunda = new App(path.join(amostras, 'curto.wav'), { dados: app.dados }); segunda.iniciar();
      for (let t = 0; t < 8000 && segunda.vivo(); t += 250) await esperar(250);
      await esperar(800); const visivel2 = (await app.cmd({ op: 'visivel', janela: 'principal' })).valor;
      ok('O2 abrir o programa de novo (segunda instância) mostra a janela que estava escondida', !segunda.vivo() && visivel2 === true, `visível=${visivel2}`);
      segunda.matar(); app.matar(); await esperar(1200);
    }

    // ---------- A: mãos livres com colagem; português + inglês; som de início (1 chamada real) ----------
    if (quer('A') && orcamento()) {
      app = new App(path.join(amostras, 'misto.wav')); app.semear({ somInicio: true }); app.iniciar(); await app.aguardarPronto();
      const r = await comTentativas('A', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE');
        const gravandoCaptura = (async () => { await aposJanela(5500); try { await app.captura('barra', 'barra-gravando.png'); } catch {} })();
        const rr = await janelaTeste([toque(0), toque(400), toque(600 + 14500), fim(600 + 14500 + 300)], { espera: 25000 });
        await gravandoCaptura; 
        return rr;
      });
      if (!r) ok('A0 janela de teste manteve o foco', false);
      else {
        const item = (await app.historico())[0];
        console.log('A: texto colado:', JSON.stringify(r.texto), '| menus:', r.menus, '| abortou:', r.abortou, '| idioma:', r.idiomaAntes, '->', r.idiomaDepois);
        ok('A1 mãos livres (dois toques) gravou, enviou e terminou com o terceiro toque', !!item && item.estado === 'ok', item && item.estado);
        const t = (item?.texto || '').toLowerCase();
        ok('A2 português reconhecido (a voz sintética estraga "clínica", então confere outras palavras)', /preciso marcar/.test(t) && /obrigado/.test(t), item?.texto);
        ok('A3 inglês reconhecido, sem tradução', /quarterly invoice/.test(t) && /friday/.test(t), item?.texto);
        ok('A4 texto colado na janela de teste, igual ao do histórico', !!item && r.texto.trim() === item.texto.trim() && r.texto.length > 0, JSON.stringify(r.texto));
        ok('A5 menu do Alt não abriu', r.menus === 0 && !r.abortou, `menus=${r.menus} ${r.abortou}`);
        await esperar(2500);
        ok('A6 área de transferência restaurada depois da espera', lerArea() === 'AREA-ORIGINAL-DO-TESTE', lerArea() === 'AREA-ORIGINAL-DO-TESTE' ? '' : 'não voltou');
        ok('A7 áudio salvo em disco', !!item?.audio && fs.existsSync(path.join(app.dados, 'audio', item.audio)));
        const marcas = await app.js(`JSON.stringify([performance.getEntriesByName('gravador').map((e) => e.startTime), performance.getEntriesByName('bipe').map((e) => e.startTime)])`, 'barra');
        const [mg, mb] = JSON.parse(marcas);
        ok('A9 som de início tocou uma vez e só depois de o gravador estar captando', mb.length === 1 && mg.length === 1 && mb[0] >= mg[0], marcas);
        fs.writeFileSync(path.join(telas, 'ultimo-audio-A.txt'), item?.audio || '');
        try { fs.copyFileSync(path.join(app.dados, 'audio', item.audio), path.join(tmp, 'gravado-pelo-app.webm')); } catch {}
        console.log('A: texto do webm gravado pelo app (K):', JSON.stringify(item?.texto));
      }
      app.matar(); await esperar(1500);
    }

    // ---------- B: segurar e falar com colagem real + colar o último texto (1 chamada real) ----------
    if (quer('B') && orcamento()) {
      app = new App(path.join(amostras, 'curto.wav')); app.iniciar(); await app.aguardarPronto();
      const r = await comTentativas('B', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE');
        return janelaTeste([segurar(0, 2500), fim(2800)], { espera: 20000 });
      });
      if (!r) ok('B0 janela de teste manteve o foco', false);
      else {
        const item = (await app.historico())[0];
        console.log('B: texto colado:', JSON.stringify(r.texto), '| menus:', r.menus);
        ok('B1 segurar, falar e soltar grava e transcreve', !!item && item.estado === 'ok' && /obrigado/i.test(item.texto), item?.texto);
        ok('B2 texto real colado na janela de teste, igual ao histórico', !!item && r.texto.trim() === item.texto.trim() && r.texto.length > 0, JSON.stringify(r.texto));
        ok('B3 menu do Alt não abriu', r.menus === 0 && !r.abortou);
        await esperar(2500); ok('B4 área de transferência devolvida', lerArea() === 'AREA-ORIGINAL-DO-TESTE');
        // colar o último texto (nenhuma chamada)
        const chamadasAntes = chamadas();
        const u1 = await comTentativas('B-ultimo', async () => { fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE'); return janelaTeste([ultimoTexto(0), fim(500)], { espera: 5000 }); });
        console.log('B-ultimo: colado:', JSON.stringify(u1?.texto), '| menus:', u1?.menus, '| idioma:', u1?.idiomaAntes, '->', u1?.idiomaDepois);
        ok('B5 Alt+Shift+1 cola o último texto de novo na janela de teste, sem chamar a API', !!u1 && !!item && u1.texto.trim() === item.texto.trim() && chamadas() === chamadasAntes, JSON.stringify(u1?.texto) + ' | chamadas na colagem: ' + (chamadas() - chamadasAntes));
        ok('B6 colar o último texto não abre o menu do Alt', !!u1 && u1.menus === 0 && !u1.abortou);
        await esperar(2500); ok('B7 a área de transferência volta depois de colar o último texto', lerArea() === 'AREA-ORIGINAL-DO-TESTE');
        // outro programa mexe na área durante a espera: não pode ser sobrescrito
        const poke = spawn('powershell', ['-NoProfile', '-STA', '-Command', `$f = Get-Date; while (((Get-Date) - $f).TotalSeconds -lt 20) { if ((Get-Clipboard -Raw) -like '*${(item?.texto || 'zzz').split(' ')[0]}*') { Set-Clipboard -Value 'OUTRO-PROGRAMA'; break }; Start-Sleep -Milliseconds 15 }`], { stdio: 'ignore', env: envBase }); processos.add(poke.pid);
        const u2 = await comTentativas('B-ultimo-2', async () => { fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE'); return janelaTeste([ultimoTexto(0), fim(500)], { espera: 5000 }); });
        await esperar(2500); try { poke.kill(); } catch {} processos.delete(poke.pid);
        const depois = lerArea();
        ok('B8 se outro programa mexeu na área durante a espera, o MarcType não devolve por cima', depois === 'OUTRO-PROGRAMA' && !!u2 && u2.texto.trim() === item.texto.trim(), `área depois = ${depois === 'OUTRO-PROGRAMA' ? 'OUTRO-PROGRAMA' : '(outra coisa)'}; colado ${JSON.stringify(u2?.texto)}`);
        // colagem que falha: o texto fica na área, a barrinha avisa e o botão Copiar funciona (clique real)
        const alvo = reAlvo(); fs.writeFileSync(falhaColagem, '1');
        const u3 = await comTentativas('B-copiar', async () => {
          fs.writeFileSync(foco, '0'); fs.rmSync(alvo, { force: true }); escreverArea('AREA-ORIGINAL-DO-TESTE');
          const cap = quandoBarra(app, /^aviso\|/, { captura: 'barra-aviso-copiar.png', alvo });
          const rr = await janelaTeste([ultimoTexto(0), clicar(3000), fim(4300)], { espera: 3000, alvo });
          rr.barraVista = await cap; return rr;
        });
        fs.rmSync(falhaColagem, { force: true });
        const cl = u3 && u3.cliques && u3.cliques[0];
        console.log('B-copiar:', JSON.stringify({ barra: u3?.barraVista, clique: cl, texto: u3?.texto }));
        ok('B9 colagem que falha: nada colado, a barrinha avisa e oferece Copiar', !!u3 && u3.texto === '' && /^aviso\|Não consegui colar.*\|Copiar$/.test(u3.barraVista || ''), u3?.barraVista);
        ok('B10 clique real no Copiar: clicou, o foco da janela de teste não mudou e nada foi ativado', !!cl && cl.feito && cl.focoMantido && cl.ativacoes === 0, JSON.stringify(cl));
        await esperar(500);
        ok('B11 depois do clique o texto está na área de transferência', lerArea() === item?.texto, lerArea() === item?.texto ? '' : '(diferente)');
      }
      app.matar(); await esperar(1500);
    }

    // ---------- E: Esc curto, Esc longo e Desfazer com clique real na barrinha (1 chamada real) ----------
    if (quer('E')) {
      app = new App(path.join(amostras, 'curto.wav')); app.iniciar(); await app.aguardarPronto();
      const curto = await comTentativas('E-curto', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0');
        const v = vigiar(app);
        const rr = await janelaTeste([[{ t: 0, a: 'alt-baixo' }, { t: 40, a: 'um-baixo' }, { t: 140, a: 'um-baixo' }, { t: 380, a: 'esc' }, { t: 520, a: 'um-cima' }, { t: 580, a: 'alt-cima' }], fim(1000)], { espera: 1500 });
        await esperar(1200); v.parar = true; rr.gravandoVisto = v.gravando; rr.barra = v.barra; return rr;
      });
      const h1 = await app.historico();
      ok('E1 Esc com menos de meio segundo: a gravação existiu e foi descartada de vez (nenhum item, nada de Desfazer)', !!curto && curto.gravandoVisto && h1.length === 0 && !curto.barra.some((x) => /^cancelado\|/.test(x.b)), `visto=${curto?.gravandoVisto} itens=${h1.length} barra=${JSON.stringify((curto?.barra || []).map((x) => x.b))}`);
      if (orcamento()) {
        const alvo = reAlvo();
        const longo = await comTentativas('E-longo', async () => {
          await app.limparHistorico(); fs.writeFileSync(foco, '0'); fs.rmSync(alvo, { force: true }); escreverArea('AREA-ORIGINAL-DO-TESTE');
          const cap = quandoBarra(app, /^cancelado\|/, { captura: 'barra-cancelado-desfazer.png', alvo });
          const v = vigiar(app);
          const rr = await janelaTeste([toque(0), toque(400), esc(3000), clicar(4000), fim(4300)], { espera: 20000, alvo });
          rr.barraVista = await cap; v.parar = true; rr.barra = v.barra; return rr;
        });
        const h2 = await app.historico(); const item = h2[0];
        const cl = longo && longo.cliques && longo.cliques[0];
        console.log('E-longo:', JSON.stringify({ barraVista: longo?.barraVista, clique: cl, texto: longo?.texto, estados: (longo?.barra || []).map((x) => x.b) }));
        ok('E2 Esc com mais de meio segundo: o áudio foi guardado e a barrinha ofereceu Desfazer', !!longo && /^cancelado\|Gravação cancelada\|Desfazer$/.test(longo.barraVista || ''), longo?.barraVista);
        ok('E3 clique real no Desfazer: clicou, o foco da janela de teste não mudou e nada foi ativado', !!cl && cl.feito && cl.focoMantido && cl.ativacoes === 0, JSON.stringify(cl));
        ok('E4 Desfazer transcreveu e colou o texto na janela de teste', !!item && item.estado === 'ok' && /obrigado/i.test(item.texto) && longo.texto.trim() === item.texto.trim(), JSON.stringify(longo?.texto));
        await esperar(2500); ok('E5 área de transferência devolvida depois do Desfazer', lerArea() === 'AREA-ORIGINAL-DO-TESTE');
        // Esc longo sem Desfazer: some o botão, o item fica Cancelado e dá para transcrever pelo histórico (sem colar)
        await app.limparHistorico(); fs.writeFileSync(semRede, '1');
        const v2 = await comTentativas('E-longo-2', async () => { await app.limparHistorico(); fs.writeFileSync(foco, '0'); return janelaTeste([toque(0), toque(400), esc(2500), fim(9500)], { espera: 1500 }); });
        const h3 = await app.historico(); const canc = h3[0]; const barraVisivelDepois = (await app.cmd({ op: 'visivel', janela: 'barra' })).valor;
        ok('E6 sem clicar, depois de 5 s o botão some e o item continua "Cancelado", com áudio', !!v2 && !!canc && canc.estado === 'cancelado' && !!canc.audio && barraVisivelDepois === false, `${canc && canc.estado} | barra visível: ${barraVisivelDepois}`);
        const r = await app.js(`window.marctype.retranscrever(${JSON.stringify(canc.id)})`);
        const h4 = await app.historico();
        ok('E7 "Transcrever" pelo histórico com a rede caída: dá erro, o item continua Cancelado e nada foi colado', r.ok === false && h4[0].estado === 'cancelado', JSON.stringify(r));
        fs.rmSync(semRede, { force: true });
      }
      app.matar(); await esperar(1500);
    }

    // ---------- R: recusa de gravação durante a transcrição (sem chamada: rede simulada com atraso) ----------
    if (quer('R')) {
      app = new App(path.join(amostras, 'curto.wav'), { env: { MARCTYPE_TESTE_ATRASO_REDE_MS: '7000' } }); app.iniciar(); await app.aguardarPronto();
      fs.writeFileSync(semRede, '1');
      const r = await comTentativas('R', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0');
        const v = vigiar(app);
        const rr = await janelaTeste([segurar(0, 2500), segurar(4500, 1500), fim(6500)], { espera: 9000 });
        await esperar(1500); v.parar = true; rr.barra = v.barra; return rr;
      });
      const h = await app.historico();
      console.log('R: barra ->', JSON.stringify((r?.barra || []).map((x) => x.b)));
      ok('R1 segunda gravação durante a transcrição é recusada com aviso (a barrinha mostra "Ainda transcrevendo")', !!r && r.barra.some((x) => /^erro\|Ainda transcrevendo/.test(x.b)), '');
      ok('R2 sem fila: só existe o item da primeira gravação (e ele terminou Pendente pela rede simulada)', h.length === 1 && h[0].estado === 'pendente', JSON.stringify(h.map((x) => x.estado)));
      ok('R3 nenhuma gravação nova começou durante a transcrição (a barrinha não voltou a "Gravando" depois de "Transcrevendo")', !!r && !(() => { const i = r.barra.findIndex((x) => /^transcrevendo\|/.test(x.b)); return i >= 0 && r.barra.slice(i).some((x) => /^gravando\|/.test(x.b)); })());
      fs.rmSync(semRede, { force: true });
      // passado o atraso, uma nova gravação volta a ser aceita
      const depois = await comTentativas('R-depois', async () => { await app.limparHistorico(); fs.writeFileSync(foco, '0'); fs.writeFileSync(semRede, '1'); const v = vigiar(app); const rr = await janelaTeste([segurar(0, 1800), fim(2100)], { espera: 1500 }); v.parar = true; rr.gravando = v.gravando; return rr; });
      ok('R4 terminada a transcrição, uma gravação nova volta a ser aceita', !!depois && depois.gravando === true, '');
      fs.rmSync(semRede, { force: true });
      app.matar(); await esperar(1500);
    }

    // ---------- D: falha de rede vira Pendente e nova tentativa funciona (1 chamada real) ----------
    if (quer('D') && orcamento()) {
      app = new App(path.join(amostras, 'curto.wav')); app.iniciar(); await app.aguardarPronto();
      fs.writeFileSync(semRede, '1');
      const r = await comTentativas('D', async () => { await app.limparHistorico(); fs.writeFileSync(foco, '0'); return janelaTeste([segurar(0, 2500), fim(2800)], { espera: 3500 }); });
      let h = await app.historico(); let novo = h.find((x) => x.estado === 'pendente');
      for (let t = 0; !novo && t < 15000; t += 500) { await esperar(500); h = await app.historico(); novo = h.find((x) => x.estado === 'pendente'); }
      ok('D1 segurar e soltar sem rede vira Pendente, com áudio guardado', !!novo && !!novo.audio && fs.existsSync(path.join(app.dados, 'audio', novo.audio)), novo && novo.erro);
      ok('D2 nada foi colado quando a transcrição falhou', !!r && r.texto === '', JSON.stringify(r?.texto));
      await app.js("document.getElementById('busca').focus()"); await esperar(500);
      await app.captura('principal', 'tela-pendente.png');
      fs.rmSync(semRede, { force: true });
      await app.js("[...document.querySelectorAll('.acoes button')].find((b) => b.textContent === 'Tentar de novo').click()");
      const feito = novo && await aguardarEstado(app, novo.id, 'ok');
      ok('D3 "Tentar de novo" (rede de volta) transcreve o pendente, sem colar na janela de quem usa o computador', !!feito && /obrigado/i.test(feito.texto), feito && feito.texto);
      app.matar(); await esperar(1500);
    }

    // ---------- M: microfone que some no meio da gravação (1 chamada real) + recuperação ----------
    if (quer('M') && orcamento()) {
      app = new App(path.join(amostras, 'misto.wav'), { quente: true, loop: true }); app.iniciar(); await app.aguardarPronto();
      const r = await comTentativas('M', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE');
        const v = vigiar(app);
        const sumir = (async () => { await aposJanela(7500); try { return await app.js(`(() => { const t = fluxo.getAudioTracks(); t.forEach((x) => x.stop()); return t.length + ' faixa(s) paradas'; })()`, 'barra'); } catch (e) { return 'erro ' + e.message; } })();
        const rr = await janelaTeste([toque(0), toque(400), fim(9500)], { espera: 20000 });
        rr.sumiu = await sumir; v.parar = true; rr.barra = v.barra; return rr;
      });
      const h = await app.historico(); const item = h[0];
      console.log('M: sumiu ->', r?.sumiu, '| barra ->', JSON.stringify((r?.barra || []).map((x) => x.b)), '| texto:', JSON.stringify(r?.texto));
      ok('M1 microfone parou no meio (faixas paradas por fora): o app avisou "O microfone parou"', !!r && r.barra.some((x) => /O microfone parou/.test(x.b)), r?.sumiu);
      ok('M2 o que foi captado até ali foi transcrito e colado (não ficou preso, não apagou)', !!item && item.estado === 'ok' && item.texto.length > 5 && r.texto.trim() === item.texto.trim(), JSON.stringify(item?.texto));
      ok('M3 a gravação durou menos que o tempo da janela de teste (parou quando o microfone sumiu, não no terceiro toque)', !!item && item.duracaoMs < 9000, `${item?.duracaoMs} ms`);
      // depois disso o app continua utilizável: nova gravação (rede caída, sem chamada)
      fs.writeFileSync(semRede, '1');
      const r2 = await comTentativas('M-depois', async () => { await app.limparHistorico(); fs.writeFileSync(foco, '0'); return janelaTeste([segurar(0, 2000), fim(2300)], { espera: 3000 }); });
      await esperar(1500); const h2 = await app.historico();
      ok('M4 depois do microfone sumir, uma gravação nova abre outro fluxo e grava (Pendente por rede simulada, com áudio)', !!r2 && h2.length === 1 && h2[0].estado === 'pendente' && !!h2[0].audio, JSON.stringify(h2.map((x) => [x.estado, x.duracaoMs])));
      fs.rmSync(semRede, { force: true });
      app.matar(); await esperar(1500);
    }

    // ---------- L: limite de gravação (encurtado), aviso, trocas recusadas durante a gravação, barrinha preservada (sem chamada) ----------
    if (quer('L')) {
      app = new App(path.join(amostras, 'curto.wav'), { loop: true, quente: true, env: { MARCTYPE_TESTE_LIMITE_MS: '14000', MARCTYPE_TESTE_AVISO_ANTES_MS: '5000', MARCTYPE_TESTE_ATRASO_REDE_MS: '3000' } });
      semearItem(app.dados, { id: 'semente', audio: 'semente.wav', texto: 'Texto antigo que precisa continuar', estado: 'ok' }, 'curto.wav');
      app.iniciar(); await app.aguardarPronto(); fs.writeFileSync(semRede, '1');
      let checagens = null;
      const r = await comTentativas('L', async () => {
        fs.writeFileSync(foco, '0');
        const v = vigiar(app);
        const durante = (async () => {
          await aposJanela(6500);
          const c = {};
          c.pausar = await app.js('window.marctype.pausarAtalho()');
          const cfg0 = (await app.js('window.marctype.config()')).config;
          const resp = await app.js(`window.marctype.salvarConfig({ ...(${JSON.stringify(cfg0)}), atalho: 'Ctrl+Alt+F9' })`);
          c.atalhoDepois = resp.config.atalho; c.aviso = resp.aviso;
          c.registradoAlt1 = (await app.cmd({ op: 'registrado', acelerador: 'Alt+1' })).valor;
          const antes = (await app.barra()).split('|')[0];
          await app.js("window.__rt = window.marctype.retranscrever('semente'); window.__tt = window.marctype.tentarTodos(); 1");   // não espera terminar: fica em andamento (atraso de 3 s)
          await esperar(800); c.barraAntes = antes; c.barraDepois = (await app.barra()).split('|')[0];
          c.apagarDuranteTranscricao = await app.js(`window.marctype.apagar('semente')`);
          c.dupla = await app.js(`window.marctype.retranscrever('semente')`);
          c.resultadoRetranscrever = await app.js('window.__rt');
          return c;
        })();
        const rr = await janelaTeste([toque(0), toque(400), fim(19500)], { espera: 2000 });
        checagens = await durante; v.parar = true; rr.barra = v.barra; return rr;
      });
      const h = await app.historico(); const grav = h.find((x) => x.id !== 'semente'); const sem = h.find((x) => x.id === 'semente');
      console.log('L: checagens ->', JSON.stringify(checagens), '| barra ->', JSON.stringify((r?.barra || []).map((x) => [x.ms, x.b])));
      ok('L1 avisa "Faltam 5 s para o limite" antes de parar', !!r && r.barra.some((x) => /Faltam 5 s para o limite de 14 s/.test(x.b)), '');
      ok('L2 no limite (14 s, encurtado no teste) para sozinho e transcreve; a gravação durou cerca de 14 s', !!grav && grav.duracaoMs >= 13000 && grav.duracaoMs <= 16500 && !!grav.audio, `${grav?.duracaoMs} ms, estado ${grav?.estado}`);
      ok('L3 depois do limite o atalho voltou ao repouso (um novo toque simples não deixa nada preso)', !!r && r.barra.some((x) => /^transcrevendo\|Limite de 14 s/.test(x.b)), '');
      ok('L4 trocar o atalho no meio da gravação é recusado (atalho continua o mesmo, aviso na tela, Alt+1 segue ligado)', !!checagens && checagens.pausar === false && checagens.atalhoDepois === 'Alt+1' && /Termine a gravação/.test(checagens.aviso || '') && checagens.registradoAlt1 === true, JSON.stringify(checagens && { pausar: checagens.pausar, atalho: checagens.atalhoDepois, reg: checagens.registradoAlt1 }));
      ok('L5 "Transcrever de novo" e "Tentar todos" no meio de uma gravação não mexem na barrinha', !!checagens && /^(gravando|travado)$/.test(checagens.barraAntes) && checagens.barraDepois === checagens.barraAntes, `${checagens && checagens.barraAntes} -> ${checagens && checagens.barraDepois}`);
      ok('L6 apagar um item em transcrição é recusado, e pedir de novo a mesma transcrição também', !!checagens && checagens.apagarDuranteTranscricao === false && checagens.dupla.ok === false && /já está sendo/.test(checagens.dupla.erro), JSON.stringify(checagens && [checagens.apagarDuranteTranscricao, checagens.dupla]));
      await esperar(5000);
      const semDepois = (await app.historico()).find((x) => x.id === 'semente');
      ok('L7 transcrever de novo falhou (rede simulada): o item mantém o texto bom e o estado "ok" (não vira Pendente)', !!semDepois && semDepois.estado === 'ok' && semDepois.texto === 'Texto antigo que precisa continuar', semDepois && `${semDepois.estado}`);
      ok('L8 depois do limite, uma gravação nova é aceita normalmente (o atalho voltou ao repouso)', await (async () => { const rr = await comTentativas('L-depois', async () => { fs.writeFileSync(foco, '0'); const v = vigiar(app); const x = await janelaTeste([segurar(0, 1500), fim(1800)], { espera: 1500 }); v.parar = true; x.gravando = v.gravando; return x; }); return !!rr && rr.gravando === true; })());
      fs.rmSync(semRede, { force: true });
      app.matar(); await esperar(1500);
    }

    // ---------- S: microfone sem som, e erro de gravação com áudio já guardado (sem chamada) ----------
    if (quer('S')) {
      app = new App(path.join(amostras, 'silencio.wav')); app.iniciar(); await app.aguardarPronto();
      fs.writeFileSync(semRede, '1');
      const r = await comTentativas('S', async () => {
        await app.limparHistorico(); fs.writeFileSync(foco, '0');
        const v = vigiar(app);
        const erroMeio = (async () => { await aposJanela(5200); try { return await app.js(`(() => { window.marctype.erroGravacao(atual.id, 'Erro de teste no gravador.'); return true; })()`, 'barra'); } catch (e) { return 'erro ' + e.message; } })();
        const rr = await janelaTeste([toque(0), toque(400), fim(7500)], { espera: 2500 });
        rr.erroMeio = await erroMeio; v.parar = true; rr.barra = v.barra; return rr;
      });
      const h = await app.historico();
      console.log('S: barra ->', JSON.stringify((r?.barra || []).map((x) => [x.ms, x.b])));
      ok('S1 áudio mudo: depois de 2 s a barrinha avisa "Não estou ouvindo nada"', !!r && r.barra.some((x) => /gravando\|Não estou ouvindo nada/.test(x.b) || /travado\|Não estou ouvindo nada/.test(x.b)), '');
      ok('S2 erro do gravador com áudio já guardado: a gravação não é apagada, vai para transcrição e fica (Pendente, rede simulada) com o áudio', h.length === 1 && !!h[0].audio && h[0].estado === 'pendente', JSON.stringify(h.map((x) => [x.estado, !!x.audio, x.duracaoMs])));
      fs.rmSync(semRede, { force: true });
      app.matar(); await esperar(1500);
    }

    // ---------- C: configurações e chave pela tela (nenhuma chamada) ----------
    if (quer('C')) {
      app = new App(path.join(amostras, 'curto.wav')); app.iniciar(); await app.aguardarPronto();
      const lerCfg = () => JSON.parse(fs.readFileSync(path.join(app.dados, 'config.json'), 'utf8'));
      await app.js("document.getElementById('aba-config').click()"); await esperar(800);
      await app.js("(() => { const m = document.getElementById('modelo'); m.value = 'scribe_v2'; m.dispatchEvent(new Event('change')); const d = document.getElementById('dicionario'); d.value = 'Maria Silva\\nPorto Alegre\\ntermo<ruim>'; d.dispatchEvent(new Event('change')); const n = document.getElementById('dias'); n.value = '7'; n.dispatchEvent(new Event('change')); const s = document.getElementById('som-inicio'); s.checked = true; s.dispatchEvent(new Event('change')); })()");
      await esperar(800);
      const c = lerCfg();
      ok('C1 configurações mudadas na tela ficam gravadas (modelo, dias, dicionário sem o termo inválido, som de início)', c.modelo === 'scribe_v2' && c.apagarAudiosDias === 7 && JSON.stringify(c.dicionario) === '["Maria Silva","Porto Alegre"]' && c.somInicio === true, JSON.stringify([c.modelo, c.apagarAudiosDias, c.dicionario, c.somInicio]));
      ok('C2 aviso de custo do dicionário (20%) está na tela', await app.js("document.body.textContent.includes('aumenta o custo da transcrição em 20%')"));
      ok('C2b a tela diz que o microfone fica aberto por 15 s', await app.js("document.body.textContent.includes('15 segundos')"));
      const depois = await app.js("(async () => window.marctype.salvarConfig({ ...(await window.marctype.config()).config, atalho: 'Ctrl+Alt+F9' }))()");
      ok('C3 trocar o atalho (fora de gravação) religa sem erro', depois.config.atalho === 'Ctrl+Alt+F9' && !depois.erroAtalho, depois.erroAtalho);
      await app.js("(async () => window.marctype.salvarConfig({ ...(await window.marctype.config()).config, atalho: 'Alt+1' }))()");
      const fake = 'chave-falsa-de-teste-' + 'z'.repeat(12);
      const comChave = await app.js(`window.marctype.salvarChave('${fake}')`);
      const bruto = fs.readFileSync(path.join(app.dados, 'config.json'), 'utf8');
      ok('C4 chave digitada vira "campo", fica cifrada em disco e não volta para a tela', comChave.chave.origem === 'campo' && !bruto.includes(fake) && !JSON.stringify(comChave).includes(fake), bruto.includes('chaveCifrada') ? 'cifrada' : '');
      const semChave = await app.js('window.marctype.apagarChave()');
      ok('C5 remover a chave digitada volta para a variável de ambiente', semChave.chave.origem === (process.env.ELEVENLABS_API_KEY ? 'ambiente' : null), semChave.chave.origem);
      app.matar();
    }

    // ---------- F: padrão de produção (microfone aberto, áudio em laço), duas gravações seguidas sem rede ----------
    if (quer('F')) {
      const arqErro = path.join(tmp, 'stderr.txt');
      app = new App(path.join(amostras, 'curto.wav'), { quente: true, loop: true, stderr: arqErro }); app.iniciar(); await app.aguardarPronto();
      fs.writeFileSync(semRede, '1');
      const t0 = Date.now(); const visto = new Map(); let parar = false;
      const vigia = (async () => { while (!parar) { try { for (const i of await app.historico()) { const k = `${i.id.slice(0, 4)}:${i.estado}`; if (!visto.has(k)) visto.set(k, Date.now() - t0); } } catch {} await esperar(200); } })();
      await comTentativas('F-1', async () => { fs.writeFileSync(foco, '0'); return janelaTeste([segurar(0, 2500), fim(2800)], { espera: 3500 }); });
      await esperar(3000);
      await comTentativas('F-2', async () => { fs.writeFileSync(foco, '0'); return janelaTeste([segurar(0, 2500), fim(2800)], { espera: 3500 }); });
      await esperar(3000); parar = true; await vigia;
      const h = (await app.historico()).filter((x) => x.estado !== 'ok');
      ok('F1 duas gravações seguidas (microfone aberto, produção) viraram Pendente (rede simulada)', h.length >= 2 && h.every((x) => x.estado === 'pendente' && x.audio), JSON.stringify(h.map((x) => [x.estado, x.duracaoMs])));
      const tempos = h.map((x) => { const k = x.id.slice(0, 4); return visto.get(k + ':pendente') - visto.get(k + ':gravando'); });
      ok('F2 de "gravando" até "pendente" em menos de 5,5 s (segurou 2,5 s)', tempos.length >= 2 && tempos.every((t) => t < 5500), JSON.stringify(tempos));
      await esperar(500); const sobra = fs.readFileSync(arqErro, 'utf8').trim();
      ok('F3 nada na saída de erro do app', sobra === '', sobra.slice(0, 300));
      fs.rmSync(semRede, { force: true });
      app.matar(); await esperar(1500);
    }

    // ---------- G: ações do histórico, instância única, bandeja e neutralização (nenhuma chamada) ----------
    if (quer('G')) {
      app = new App(path.join(amostras, 'curto.wav'));
      semearItem(app.dados, { id: 'semente', audio: 'semente.wav', texto: 'Olá mundo de teste' }, 'curto.wav');
      app.iniciar(); await app.aguardarPronto(); await esperar(800);
      const contar = () => app.js("document.querySelectorAll('.cartao').length");
      const buscar = async (q) => { await app.js(`(() => { const b = document.getElementById('busca'); b.value = ${JSON.stringify(q)}; b.dispatchEvent(new Event('input')); })()`); await esperar(500); return contar(); };
      ok('G1 buscar acha o item, mesmo sem acento ("ola mundo")', (await buscar('ola mundo')) === 1);
      ok('G2 buscar algo que não existe mostra zero itens e a mensagem', (await buscar('zzzz')) === 0 && await app.js("!document.getElementById('vazio').hidden"));
      await buscar('');
      escreverArea('AREA-ORIGINAL-DO-TESTE');
      await app.js("[...document.querySelectorAll('.acoes button')].find((b) => b.textContent === 'Copiar').click()"); await esperar(500);
      const copiado = lerArea();
      ok('G3 Copiar coloca o texto na área de transferência', copiado === 'Olá mundo de teste', copiado);
      await app.js("[...document.querySelectorAll('.acoes button')].find((b) => b.textContent === 'Ouvir').click()"); await esperar(1500);
      const aud = await app.js("(() => { const a = document.querySelector('audio'); return a ? { erro: a.error && a.error.code, estado: a.readyState, dur: a.duration } : null; })()");
      ok('G4 Ouvir toca o áudio (blob permitido pela CSP, sem erro)', !!aud && aud.erro === null && aud.estado >= 1 && aud.dur > 1, JSON.stringify(aud));
      await app.js("[...document.querySelectorAll('.acoes button')].find((b) => b.textContent === 'Apagar').click()");
      await app.js("[...document.querySelectorAll('.acoes button')].find((b) => /Apagar/.test(b.textContent)).click()"); await esperar(800);
      ok('G5 Apagar (com confirmação) tira o item e o arquivo de áudio', (await contar()) === 0 && !fs.existsSync(path.join(app.dados, 'audio', 'semente.wav')) && (await app.historico()).length === 0);
      const segunda = new App(path.join(amostras, 'curto.wav'), { dados: app.dados }); segunda.iniciar();
      for (let t = 0; t < 8000 && segunda.vivo(); t += 250) await esperar(250);
      ok('G6 segunda instância com a mesma pasta de dados encerra, a primeira continua respondendo', !segunda.vivo() && (await app.js('1 + 1')) === 2);
      await app.cmd({ op: 'fechar', janela: 'principal' }); await esperar(800);
      const visivel = (await app.cmd({ op: 'visivel', janela: 'principal' })).valor;
      ok('G7 fechar a janela (como o botão X) esconde, o app continua vivo e respondendo', app.vivo() && visivel === false && (await app.js('1 + 1')) === 2, 'visível=' + visivel);
      app.matar(); await esperar(1500);
      // neutralização: Alt solto antes do 1 é a ordem que abre o menu
      fs.writeFileSync(semRede, '1');
      const menus = {};
      for (const [nome, semNeutralizar] of [['sem', true], ['com', false]]) {
        app = new App(path.join(amostras, 'curto.wav'), { semNeutralizar }); app.iniciar(); await app.aguardarPronto();
        const r = await comTentativas('G8-' + nome, async () => { fs.writeFileSync(foco, '0'); return janelaTeste([[{ t: 0, a: 'alt-baixo' }, { t: 40, a: 'um-baixo' }, { t: 140, a: 'um-baixo' }, { t: 240, a: 'um-baixo' }, { t: 1200, a: 'alt-cima' }, { t: 1260, a: 'um-cima' }], fim(3700)], { espera: 2500 }); });
        menus[nome] = r ? r.menus : -1; if (r && r.abortou) console.log('G: aviso', nome, r.abortou);
        app.matar(); await esperar(1500);
      }
      fs.rmSync(semRede, { force: true });
      ok('G8 sem a neutralização o menu do Alt abre (controle); com ela não abre', menus.sem >= 1 && menus.com === 0, JSON.stringify(menus));
    }

    // ---------- J: modelo scribe_v2 (1 chamada real) pelo caminho "transcrever de novo" do histórico ----------
    if (quer('J') && orcamento()) {
      app = new App(path.join(amostras, 'curto.wav'));
      app.semear({ modelo: 'scribe_v2' });
      semearItem(app.dados, { id: 'v2', audio: 'v2.wav', texto: 'TEXTO-ANTIGO-DA-SEMENTE' }, 'curto.wav');
      app.iniciar(); await app.aguardarPronto();
      const area = lerArea();
      const r = await app.js("window.marctype.retranscrever('v2')", 'principal', 60000);
      const item = (await app.historico())[0];
      console.log('J: resultado ->', JSON.stringify(r), '| texto ->', JSON.stringify(item && item.texto));
      ok('J1 scribe_v2: a API aceitou os campos e devolveu texto (chamada real)', r.ok === true && !!item && item.texto !== 'TEXTO-ANTIGO-DA-SEMENTE' && item.texto.length > 3, r.erro || item?.texto);
      ok('J2 "transcrever de novo" atualiza a linha e não cola (a área de transferência ficou como estava)', lerArea() === area);
      app.matar(); await esperar(1500);
    }

    // ---------- T: telas nos temas claro e escuro; captura de atalho nas configurações ----------
    if (quer('T')) {
      app = new App(path.join(amostras, 'curto.wav'), { env: { MARCTYPE_TESTE_TEMA: 'light' } });
      semearItem(app.dados, { id: 'ok1', audio: 'ok1.wav', texto: 'Oi, preciso marcar uma reunião na clínica. Please send the quarterly invoice before Friday.', estado: 'ok', criadoEm: '2026-12-12T14:20:00.000Z' }, 'curto.wav');
      semearItem(app.dados, { id: 'pend1', audio: 'pend1.wav', estado: 'pendente', erro: 'Sem conexão com a internet.', criadoEm: '2026-12-12T14:30:00.000Z' }, 'curto.wav');
      semearItem(app.dados, { id: 'canc1', audio: 'canc1.wav', estado: 'cancelado', criadoEm: '2026-12-12T14:40:00.000Z' }, 'curto.wav');
      app.iniciar(); await app.aguardarPronto(); await esperar(800);
      for (const tema of ['light', 'dark']) {
        await app.cmd({ op: 'tema', valor: tema }); await esperar(800);
        const escuro = await app.js("matchMedia('(prefers-color-scheme: dark)').matches");
        ok(`T-${tema}: o tema ${tema === 'dark' ? 'escuro' : 'claro'} foi aplicado na tela`, escuro === (tema === 'dark'));
        await app.js("document.getElementById('aba-historico').click()"); await esperar(500);
        await app.captura('principal', `tela-historico-${tema}.png`);
        await app.js("document.getElementById('aba-config').click()"); await esperar(1000);
        await app.js('window.scrollTo(0, 0)'); await esperar(300); await app.captura('principal', `tela-config-${tema}.png`);
        await app.js("document.scrollingElement.scrollTop = 1e6"); await esperar(500); await app.captura('principal', `tela-config-fim-${tema}.png`);
        await app.js("document.getElementById('aba-historico').click()");
      }
      // captura de atalho: teclas entregues à página (sendInputEvent), sem tocar no foco de ninguém
      await app.js("document.getElementById('aba-config').click()"); await esperar(800);
      const lerCfg = () => JSON.parse(fs.readFileSync(path.join(app.dados, 'config.json'), 'utf8'));
      await app.js("document.getElementById('mudar-ultimo').click()"); await esperar(500);
      const captando = await app.js("document.getElementById('atalho-ultimo').textContent");
      const regPausa = (await app.cmd({ op: 'registrado', acelerador: 'Alt+Shift+1' })).valor;
      await app.captura('principal', 'tela-captura-atalho.png');
      await app.cmd({ op: 'tecla', janela: 'principal', tecla: 'F10', modificadores: ['control', 'alt'] }); await esperar(900);
      const c1 = lerCfg(); const reg1 = (await app.cmd({ op: 'registrado', acelerador: 'Ctrl+Alt+F10' })).valor; const regAntigo = (await app.cmd({ op: 'registrado', acelerador: 'Alt+Shift+1' })).valor; const regPrincipal = (await app.cmd({ op: 'registrado', acelerador: 'Alt+1' })).valor;
      ok('T1 captura do atalho de "colar o último texto": a tela pede a combinação e os atalhos ficam soltos durante a captura', /Aperte a combina/.test(captando) && regPausa === false, `${captando} | Alt+Shift+1 registrado durante a captura = ${regPausa}`);
      ok('T2 a combinação apertada (Ctrl+Alt+F10) vira o novo atalho, é gravada e passa a valer; o atalho velho solta; Alt+1 continua', c1.atalhoUltimo === 'Ctrl+Alt+F10' && reg1 === true && regAntigo === false && regPrincipal === true, `${c1.atalhoUltimo} novo=${reg1} velho=${regAntigo} principal=${regPrincipal}`);
      await app.js("document.getElementById('mudar-atalho').click()"); await esperar(500);
      await app.cmd({ op: 'tecla', janela: 'principal', tecla: 'F7', modificadores: ['control', 'shift'] }); await esperar(900);
      const c2 = lerCfg();
      ok('T3 captura do atalho principal (Ctrl+Shift+F7) também grava e religa', c2.atalho === 'Ctrl+Shift+F7' && (await app.cmd({ op: 'registrado', acelerador: 'Ctrl+Shift+F7' })).valor === true, c2.atalho);
      await app.js("document.getElementById('mudar-atalho').click()"); await esperar(500);
      await app.cmd({ op: 'tecla', janela: 'principal', tecla: 'F10', modificadores: ['control', 'alt'] }); await esperar(700);
      const dup = await app.js("document.getElementById('atalho-atual').textContent");
      ok('T4 usar para gravar o mesmo atalho do outro é recusado na tela', /outro atalho/.test(dup), dup);
      await app.cmd({ op: 'tecla', janela: 'principal', tecla: 'Escape', modificadores: [] }); await esperar(700);
      const c3 = lerCfg();
      ok('T5 Esc cancela a captura e mantém o atalho de antes', c3.atalho === 'Ctrl+Shift+F7', c3.atalho);
      await app.js("(async () => window.marctype.salvarConfig({ ...(await window.marctype.config()).config, atalho: 'Alt+1', atalhoUltimo: 'Alt+Shift+1' }))()");
      app.matar(); await esperar(1500);
    }
    // ======================= AULAS (função "Gravar aula") =======================
    // Aqui o som do computador é capturado de verdade (alto-falantes). O áudio da aula sai pelos alto-falantes, e as notas vão para pastas temporárias.
    const SCR = process.env.MARCTYPE_AMOSTRAS || path.join(os.tmpdir(), 'marctype-amostras');
    const AULA5 = path.join(SCR, 'aula5min.wav');
    const notasDir = () => { const d = path.join(tmp, `notas-${++seqDados}`); fs.mkdirSync(d, { recursive: true }); return d; };
    const tocar = (wav) => { const p = spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${wav}').PlaySync()`], { stdio: 'ignore', env: envBase }); processos.add(p.pid); return new Promise((res) => p.on('exit', () => { processos.delete(p.pid); res(); })); };
    const listaAulas = (a) => a.js('window.marctype.aulasListar()');
    const estadoAulas = (a) => a.js('window.marctype.aulasEstado()');
    const aulaBotao = (a) => a.js("document.getElementById('aula-botao').click(), true");
    const abrirAbaAulas = async (a) => { await a.js("document.getElementById('aba-aulas').click(), true"); await esperar(400); };
    async function iniciarAulaUI(a, titulo) {
      await abrirAbaAulas(a);
      await a.js(`document.getElementById('aula-titulo').value = ${JSON.stringify(titulo)}, true`);
      await aulaBotao(a);
      for (let t = 0; t < 20000; t += 250) { const e = await estadoAulas(a); if (e.ativa) return e.ativa; await esperar(250); }
      return null;
    }
    async function pararAulaUI(a) { if ((await a.js("document.getElementById('aula-botao').textContent")) === 'Parar e transcrever') await aulaBotao(a); }   // nunca inicia uma aula nova por engano
    async function esperarAula(a, estado, ms = 120000, id = null) {
      for (let t = 0; t < ms; t += 500) { const l = await listaAulas(a); const i = id ? l.find((x) => x.id === id) : l[0]; if (i && i.estado === estado) return i; await esperar(500); }
      return null;
    }
    const lerRegistro = (a) => JSON.parse(fs.readFileSync(path.join(a.dados, 'aulas.json'), 'utf8')).itens;
    const botaoPorTexto = (a, texto) => a.js(`(() => { const b = [...document.querySelectorAll('#aula-lista button')].find((x) => x.textContent === ${JSON.stringify(texto)}); if (!b || b.disabled) return false; b.click(); return true; })()`);
    const notasDe = (d) => fs.readdirSync(d).filter((f) => f.endsWith('.md'));
    const tamanhoJanela = async (a, l, h, conteudo) => { await a.cmd({ op: 'tamanho', janela: 'principal', largura: l, altura: h, conteudo }); await esperar(700); };
    const semRolagem = (a) => a.js('document.documentElement.scrollWidth <= document.documentElement.clientWidth');

    // ---------- U1: a aula de 5 min de ponta a ponta + telas + segunda aula enquanto a primeira transcreve (1 chamada real, ~5 min de áudio) ----------
    if (quer('U1') && orcamento()) {
      const notas = notasDir();
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      const ativa = await iniciarAulaUI(app, 'Prova real: aula de 5 min #1');
      ok('U1.1 Gravar aula: a aula começa e o botão vira "Parar e transcrever"', !!ativa && (await app.js("document.getElementById('aula-botao').textContent")) === 'Parar e transcrever', JSON.stringify(ativa));
      const t0 = Date.now();
      await esperar(3000);
      const nivelAntes = await app.js("document.getElementById('aula-som').textContent");
      const tocando = tocar(AULA5);
      await esperar(8000);
      const somDurante = await app.js("document.getElementById('aula-som').textContent");
      const reg1 = lerRegistro(app)[0];
      const partePart = path.join(app.dados, 'aulas', `${reg1.id}-1.part`);
      const tamanho1 = fs.existsSync(partePart) ? fs.statSync(partePart).size : -1; await esperar(4000); const tamanho2 = fs.existsSync(partePart) ? fs.statSync(partePart).size : -1;
      ok('U1.2 o arquivo .part cresce em disco durante a gravação (pedaços anexados)', tamanho1 > 0 && tamanho2 > tamanho1, `${tamanho1} -> ${tamanho2} bytes`);
      ok('U1.3 a tela mostra que não chegava som antes de tocar e que chega som depois', /Aguardando|Nenhum som/.test(nivelAntes) && /Chegando som/.test(somDurante), `${nivelAntes} | ${somDurante}`);
      // telas: 640x480 e 1280x540, com a gravação rolando
      await app.cmd({ op: 'js', janela: 'principal', codigo: "window.scrollTo(0,0)" });
      await tamanhoJanela(app, 640, 480, false); await app.cmd({ op: 'captura', janela: 'principal', arquivo: path.join(SCR, 'aulas-640x480-gravando.png') });
      const r640 = await semRolagem(app); const prim640 = await app.js("(() => { const b = document.getElementById('aula-botao').getBoundingClientRect(); return b.bottom <= innerHeight && b.top >= 0; })()");
      await tamanhoJanela(app, 1280, 540, true); await app.cmd({ op: 'captura', janela: 'principal', arquivo: path.join(SCR, 'aulas-1280x540-gravando.png') });
      const r1280 = await semRolagem(app); const prim1280 = await app.js("(() => { const b = document.getElementById('aula-botao').getBoundingClientRect(); return b.bottom <= innerHeight; })()");
      ok('U1.4 aba Aulas sem rolagem horizontal e com o botão na primeira tela, em 640x480 e em 1280x540', r640 && r1280 && prim640 && prim1280, `640:${r640}/${prim640} 1280:${r1280}/${prim1280}`);
      await tamanhoJanela(app, 960, 680, true);
      await tocando; await esperar(3000);
      const duracaoEsperada = (Date.now() - t0) / 1000;
      const antesParar = Date.now();
      await pararAulaUI(app);
      const transcrevendo = await esperarAula(app, 'transcrevendo', 20000);
      ok('U1.5 ao parar, a aula vai para Transcrevendo', !!transcrevendo, transcrevendo && transcrevendo.estado);
      // segunda aula, enquanto a primeira transcreve (silenciosa: não gasta chamada)
      const ativa2 = await iniciarAulaUI(app, 'segunda enquanto a primeira transcreve');
      await esperar(2500); await pararAulaUI(app);
      const lista = await (async () => { for (let t = 0; t < 15000; t += 500) { const l = await listaAulas(app); if (l.length >= 2 && l.find((x) => x.titulo.startsWith('segunda'))?.estado === 'pendente') return l; await esperar(500); } return await listaAulas(app); })();
      const seg = lista.find((x) => x.titulo.startsWith('segunda')); const prim = lista.find((x) => x.titulo.startsWith('Prova real'));
      ok('U1.6 a segunda aula foi iniciada e encerrada enquanto a primeira transcrevia; sem som, não foi enviada', !!ativa2 && !!seg && seg.estado === 'pendente' && seg.semSom, `segunda=${seg && seg.estado}/semSom=${seg && seg.semSom} primeira=${prim && prim.estado} chamadas=${chamadas()}`);
      const pronta = await esperarAula(app, 'pronta', 240000, prim.id);
      const tTranscr = (Date.now() - antesParar) / 1000;
      ok('U1.7 a aula de 5 min vira Pronta', !!pronta, pronta ? `${tTranscr.toFixed(0)} s para transcrever` : JSON.stringify((await listaAulas(app)).map((x) => [x.estado, x.erro])));
      if (pronta) {
        const arqs = notasDe(notas);
        ok('U1.8 a nota foi salva na pasta de teste com o nome limpo (sem # e :)', arqs.length === 1 && arqs[0] === 'Aula - Prova real aula de 5 min 1.md', arqs.join('|'));
        const texto = fs.readFileSync(path.join(notas, arqs[0]), 'utf8'); fs.copyFileSync(path.join(notas, arqs[0]), path.join(SCR, 'nota-aula-5min.md'));
        const marcas = [...texto.matchAll(/^\[(\d+:)?(\d\d):(\d\d)\]/gm)].map((m) => (m[1] ? parseInt(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]));
        ok('U1.9 frontmatter, H1 com o título digitado e aviso de transcrição automática', /^---\ntags: \[aula, transcricao\]\ndata: \d{4}-\d\d-\d\d\nduracao: "\d\d:\d\d"\n---\n\n# Prova real: aula de 5 min #1\n\n> Transcrição automática/.test(texto), texto.slice(0, 220).replace(/\n/g, '\\n'));
        ok('U1.10 marcas de tempo crescentes do começo (~00:00) até perto do fim (> 4:00)', marcas.length >= 5 && marcas[0] <= 5 && marcas.every((m, i) => i === 0 || m >= marcas[i - 1]) && marcas[marcas.length - 1] > 240, `n=${marcas.length} primeira=${marcas[0]} última=${marcas[marcas.length - 1]} (aula durou ~${duracaoEsperada.toFixed(0)} s)`);
        const reg = lerRegistro(app).find((x) => x.id === prim.id);
        const aud = reg.partes[0].arquivo ? path.join(app.dados, 'aulas', reg.partes[0].arquivo) : '';
        ok('U1.11 o áudio da aula fica em disco, 1 parte, sem .part sobrando', reg.partes.length === 1 && fs.existsSync(aud) && !fs.readdirSync(path.join(app.dados, 'aulas')).some((f) => f.endsWith('.part')), `${aud && fs.statSync(aud).size} bytes, duração registrada ${reg.duracaoMs} ms`);
        console.log(`U1: aula de ${duracaoEsperada.toFixed(0)} s, ${marcas.length} parágrafos, primeira marca ${marcas[0]} s, última ${marcas[marcas.length - 1]} s, ${texto.length} caracteres; nota copiada para ${path.join(SCR, 'nota-aula-5min.md')}`);
        await app.js("document.getElementById('aba-aulas').click(), true"); await esperar(500);
        await tamanhoJanela(app, 640, 480, false); await app.cmd({ op: 'captura', janela: 'principal', arquivo: path.join(SCR, 'aulas-640x480-lista.png') });
        const rr640 = await semRolagem(app);
        await tamanhoJanela(app, 1280, 540, true); await app.cmd({ op: 'captura', janela: 'principal', arquivo: path.join(SCR, 'aulas-1280x540-lista.png') });
        const rr1280 = await semRolagem(app);
        ok('U1.12 lista de aulas (Pronta e Pendente) sem rolagem horizontal em 640x480 e 1280x540', rr640 && rr1280, `640:${rr640} 1280:${rr1280}`);
        await app.js("document.getElementById('aba-config').click(), true"); await esperar(500);
        await tamanhoJanela(app, 640, 480, false); await app.js("document.getElementById('pasta-aulas').scrollIntoView(), true"); await esperar(300);
        await app.cmd({ op: 'captura', janela: 'principal', arquivo: path.join(SCR, 'config-aulas-640x480.png') });
        ok('U1.13 Configurações (com a pasta das notas) sem rolagem horizontal em 640x480', await semRolagem(app));
        await tamanhoJanela(app, 960, 680, true);
        const bogus = await app.js("window.marctype.aulasAbrirNota('inexistente')");
        ok('U1.14 abrir nota de id que não existe é recusado', bogus.ok === false, JSON.stringify(bogus));
        const apagou = await botaoPorTexto(app, 'Apagar');   // primeiro clique só pede confirmação
        ok('U1.15 Apagar pede confirmação (primeiro clique não apaga)', apagou === true && (await listaAulas(app)).length === 2);
      }
      app.matar(); await esperar(1500);
    }

    // ---------- U2: matar o processo no meio da aula e recuperar (1 chamada real, ~30 s de áudio) ----------
    if (quer('U2') && orcamento()) {
      const notas = notasDir();
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      await iniciarAulaUI(app, 'Aula morta no meio');
      await esperar(1500); const tocando = tocar(path.join(amostras, 'misto.wav')); await tocando; await esperar(4000);
      const dados = app.dados; app.matar(); await esperar(2000);
      const orfa = fs.readdirSync(path.join(dados, 'aulas')).filter((f) => f.endsWith('.part'));
      const tamOrfa = orfa.length ? fs.statSync(path.join(dados, 'aulas', orfa[0])).size : 0;
      ok('U2.1 depois de matar o processo sobrou um .part com áudio', orfa.length === 1 && tamOrfa > 0, `${orfa} ${tamOrfa} bytes`);
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true, dados }); app.iniciar(); await app.aguardarPronto(); await esperar(800);
      const l = await listaAulas(app); const i = l[0];
      ok('U2.2 ao abrir de novo, a aula aparece como Pendente, sem transcrever sozinha', l.length === 1 && i.estado === 'pendente' && i.temAudio && chamadas() === 0, `${i && i.estado} | ${i && i.erro} | chamadas=${chamadas()}`);
      ok('U2.3 não sobra .part depois da recuperação', !fs.readdirSync(path.join(dados, 'aulas')).some((f) => f.endsWith('.part')));
      await abrirAbaAulas(app); await botaoPorTexto(app, 'Tentar de novo');
      const pronta = await esperarAula(app, 'pronta', 120000);
      ok('U2.4 "Tentar de novo" transcreve o áudio recuperado e salva a nota', !!pronta && notasDe(notas).length === 1, pronta ? '' : JSON.stringify(await listaAulas(app)));
      if (pronta) { const t = fs.readFileSync(path.join(notas, notasDe(notas)[0]), 'utf8'); console.log('U2: nota recuperada:', JSON.stringify(t.split('\n\n').slice(-2))); fs.copyFileSync(path.join(notas, notasDe(notas)[0]), path.join(SCR, 'nota-recuperada.md')); }
      app.matar(); await esperar(1500);
    }

    // ---------- U3: sem rede -> Pendente -> pasta inexistente -> tentar de novo salva sem pagar de novo (1 chamada real, ~20 s) ----------
    if (quer('U3') && orcamento()) {
      const base0 = chamadas(); const base = notasDir(); const naoExiste = path.join(base, 'ainda', 'nao', 'existe');
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true }); app.semear({ pastaAulas: naoExiste, dicionario: ['Maria Silva'] }); app.iniciar(); await app.aguardarPronto();
      await iniciarAulaUI(app, 'Rede e pasta'); await esperar(1500); await tocar(path.join(amostras, 'misto.wav')); await esperar(2000);
      fs.writeFileSync(semRede, '1');
      await pararAulaUI(app);
      const semNet = await esperarAula(app, 'pendente', 40000);
      ok('U3.1 sem rede: a aula fica Pendente com mensagem de conexão e nenhuma chamada foi paga', !!semNet && /conexão/.test(semNet.erro) && chamadas() === base0, `${semNet && semNet.erro} chamadas=${chamadas()}`);
      fs.unlinkSync(semRede);
      await abrirAbaAulas(app); await botaoPorTexto(app, 'Tentar de novo');
      let p2 = null; for (let t = 0; t < 120000; t += 500) { const x = (await listaAulas(app))[0]; if (x && x.estado === 'pendente' && /não existe/.test(x.erro)) { p2 = x; break; } await esperar(500); }
      ok('U3.2 com rede e pasta inexistente: transcreve (1 chamada) e avisa que a pasta não existe, sem criar a árvore', !!p2 && chamadas() === base0 + 1 && !fs.existsSync(path.join(base, 'ainda')), `${p2 && p2.erro} chamadas=${chamadas()}`);
      const reg = lerRegistro(app)[0];
      ok('U3.3 o texto ficou guardado no app (partes com texto)', Array.isArray(reg.partes[0].texto) && reg.partes[0].texto.length > 0, JSON.stringify(reg.partes[0].texto).slice(0, 120));
      fs.mkdirSync(naoExiste, { recursive: true });
      await botaoPorTexto(app, 'Tentar de novo');
      const pronta = await esperarAula(app, 'pronta', 30000);
      ok('U3.4 criada a pasta, "Tentar de novo" salva a nota sem chamar a transcrição de novo', !!pronta && chamadas() === base0 + 1 && notasDe(naoExiste).length === 1, `chamadas=${chamadas()} ${pronta ? '' : JSON.stringify(await listaAulas(app))}`);
      if (pronta) console.log('U3: nota:', JSON.stringify(fs.readFileSync(path.join(naoExiste, notasDe(naoExiste)[0]), 'utf8').split('\n\n').slice(-2)));
      app.matar(); await esperar(1500);
    }

    // ---------- U5: ditado Alt+1 durante uma aula (1 chamada Deepgram + 1 ElevenLabs): microfone falso para o ditado, som do sistema real para a aula ----------
    if (quer('U5') && orcamento(2)) {
      const base5 = chamadas(); const notas = notasDir();
      app = new App(path.join(amostras, 'curto.wav')); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      await app.limparHistorico();
      const ativa = await iniciarAulaUI(app, 'Aula com ditado');
      await esperar(1500);
      const tocando = tocar(path.join(amostras, 'misto.wav'));
      await esperar(2500);
      const r = await comTentativas('U5', async () => { fs.writeFileSync(foco, '0'); escreverArea('AREA-ORIGINAL-DO-TESTE'); return janelaTeste([segurar(0, 2500), fim(2800)], { espera: 20000 }); });
      await tocando;
      const aulaDepois = (await listaAulas(app))[0];
      const item = (await app.historico())[0];
      ok('U5.1 o ditado Alt+1 funcionou durante a aula (transcreveu e colou)', !!r && !!item && item.estado === 'ok' && /obrigado/i.test(item.texto) && r.texto.trim() === item.texto.trim(), JSON.stringify(item && item.texto));
      ok('U5.2 a aula continuou gravando, com som do sistema chegando, depois do ditado', !!ativa && !!aulaDepois && aulaDepois.estado === 'gravando' && aulaDepois.partes === 1, JSON.stringify(aulaDepois && [aulaDepois.estado, aulaDepois.partes]));
      await pararAulaUI(app);
      const pronta = await esperarAula(app, 'pronta', 120000);
      const hist = (await app.historico()).length;
      ok('U5.3 a aula foi transcrita (Deepgram) e salva; o histórico do ditado segue com 1 item', !!pronta && notasDe(notas).length === 1 && hist === 1 && chamadas() === base5 + 2, `chamadas=${chamadas() - base5} nota=${pronta ? 'sim' : JSON.stringify(await listaAulas(app))}`);
      if (pronta) console.log('U5: nota da aula:', JSON.stringify(fs.readFileSync(path.join(notas, notasDe(notas)[0]), 'utf8').split('\n\n').slice(-2)), '| ditado:', JSON.stringify(item.texto));
      await esperar(2500); ok('U5.4 área de transferência devolvida', lerArea() === 'AREA-ORIGINAL-DO-TESTE');
      app.matar(); await esperar(1500);
    }

    // ---------- U6: silêncio e teto encurtados (nenhuma chamada) ----------
    if (quer('U6')) {
      const notas = notasDir();
      const antes = chamadas();
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true, env: { MARCTYPE_TESTE_AULA_SILENCIO_MS: '4000' } }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      await iniciarAulaUI(app, 'silêncio');
      const i = await esperarAula(app, 'pendente', 20000);
      ok('U6.1 sem som por 4 s (silêncio de teste), a aula encerra sozinha, sem nada enviado à API', !!i && i.semSom && /Sem som/.test(i.aviso) && chamadas() === antes, `${i && i.aviso} | ${i && i.erro} | chamadas=${chamadas() - antes}`);
      ok('U6.2 o botão volta a ser "Gravar aula"', (await app.js("document.getElementById('aula-botao').textContent")) === 'Gravar aula');
      app.matar(); await esperar(1500);
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true, env: { MARCTYPE_TESTE_AULA_TETO_MS: '4000' } }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      await iniciarAulaUI(app, 'teto');
      const k = await esperarAula(app, 'pendente', 20000);
      ok('U6.3 teto (4 s de teste) encerra a aula sozinha e avisa, sem enviar nada', !!k && /limite/.test(k.aviso) && chamadas() === antes, `${k && k.aviso}`);
      app.matar(); await esperar(1500);
    }

    // ---------- U7: troca de saída de áudio (parte nova na mesma aula), pedidos de captura negados (2 chamadas reais, ~16 s de áudio) ----------
    if (quer('U7') && orcamento(2)) {
      const base7 = chamadas(); const notas = notasDir();
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      const ativa = await iniciarAulaUI(app, 'Troca de saída');
      await esperar(1500);
      const tocando = tocar(path.join(amostras, 'misto.wav'));
      await esperar(5000);
      const negPrincipal = await app.cmd({ op: 'js', janela: 'principal', gesto: true, codigo: "navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then((s) => { s.getTracks().forEach((t) => t.stop()); return 'CONCEDIDO'; }, (e) => 'negado:' + e.name)" });
      const negGravador = await app.cmd({ op: 'js', janela: 'gravador', gesto: true, codigo: "navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then((s) => { s.getTracks().forEach((t) => t.stop()); return 'CONCEDIDO'; }, (e) => 'negado:' + e.name)" });
      ok('U7.1 pedido de captura fora do início da aula é negado (janela principal e janela gravadora)', /^negado/.test(negPrincipal.valor) && /^negado/.test(negGravador.valor), `${negPrincipal.valor} | ${negGravador.valor}`);
      const sigAntes = (await listaAulas(app))[0].partes;
      await app.cmd({ op: 'js', janela: 'gravador', codigo: "atual.faixa.onended(new Event('ended')), true" });   // o que acontece quando a saída padrão muda
      await esperar(3500);
      const dep = (await listaAulas(app))[0];
      ok('U7.2 troca de saída: a aula continua gravando e passa a ter 2 partes', dep.estado === 'gravando' && dep.partes === 2 && sigAntes === 1, `partes ${sigAntes} -> ${dep.partes}, estado ${dep.estado}`);
      const somDepois = await app.js("document.getElementById('aula-som').textContent");
      await tocando; await esperar(2500);
      await pararAulaUI(app);
      const pronta = await esperarAula(app, 'pronta', 120000);
      ok('U7.3 a aula com 2 partes é transcrita (2 chamadas) e a nota tem as duas, com marcas crescentes', !!pronta && chamadas() === base7 + 2, pronta ? `chamadas=${chamadas()}` : JSON.stringify(await listaAulas(app)));
      if (pronta) {
        const t = fs.readFileSync(path.join(notas, notasDe(notas)[0]), 'utf8'); fs.copyFileSync(path.join(notas, notasDe(notas)[0]), path.join(SCR, 'nota-duas-partes.md'));
        const marcas = [...t.matchAll(/^\[(\d\d):(\d\d)\]/gm)].map((m) => Number(m[1]) * 60 + Number(m[2]));
        const reg = lerRegistro(app)[0];
        console.log('U7: marcas', marcas, 'inícios das partes (ms)', reg.partes.map((p) => p.inicioMs), 'durações (ms)', reg.partes.map((p) => p.duracaoMs), 'aviso:', reg.aviso);
        ok('U7.4 marcas em ordem e a parte 2 começa depois da parte 1', marcas.length >= 2 && marcas.every((m, i) => i === 0 || m >= marcas[i - 1]) && reg.partes.length === 2 && reg.partes[1].inicioMs > reg.partes[0].inicioMs && /saída de áudio/.test(reg.aviso || ''), `${marcas}`);
      }
      app.matar(); await esperar(1500);
    }

    // ---------- U8: sair do app no meio da aula fecha o arquivo (nenhuma chamada) ----------
    if (quer('U8')) {
      const notas = notasDir();
      app = new App(path.join(amostras, 'curto.wav'), { semFalso: true }); app.semear({ pastaAulas: notas }); app.iniciar(); await app.aguardarPronto();
      await iniciarAulaUI(app, 'Fechada com segurança'); await esperar(1500); await tocar(path.join(amostras, 'pt1.wav')); await esperar(4000);
      const dados = app.dados; const antes = chamadas();
      await app.cmd({ op: 'sair', janela: 'principal' });
      let saiu = false; for (let t = 0; t < 15000; t += 250) { if (!app.vivo()) { saiu = true; break; } await esperar(250); }
      const f = fs.readdirSync(path.join(dados, 'aulas'));
      const reg = JSON.parse(fs.readFileSync(path.join(dados, 'aulas.json'), 'utf8')).itens[0];
      ok('U8.1 sair no meio da aula: o app encerra, o áudio fica fechado (.webm, sem .part) e a aula fica Pendente', saiu && f.some((x) => x.endsWith('.webm')) && !f.some((x) => x.endsWith('.part')) && reg.estado === 'pendente' && reg.partes[0].aberta === false && chamadas() === antes, `saiu=${saiu} arquivos=${f} estado=${reg.estado} | ${reg.erro}`);
      app.matar();
    }
  } catch (e) { console.log('ERRO NO TESTE:', e.stack || e.message); resultados.push({ nome: 'execução', passou: false }); }
  finally {
    try { if (app) app.matar(); } catch {}
    devolverArea();
  }
  const falhas = resultados.filter((r) => !r.passou).length;
  console.log(`\nTentativas por teste: ${JSON.stringify(tentativas)}`);
  console.log(`Chamadas reais à API neste teste: ${chamadas()}`);
  console.log(`${resultados.length - falhas}/${resultados.length} verificações passaram. Pasta temporária: ${tmp}`);
  process.exit(falhas ? 1 : 0);
})();
