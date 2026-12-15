// Barrinha flutuante: mostra o estado e também é quem grava o microfone (a tela da barra nunca ganha foco).
const pilula = document.getElementById('pilula');
const texto = document.getElementById('texto');
const onda = document.getElementById('onda');
const acao = document.getElementById('acao');
const g = onda.getContext('2d');
const TEXTOS = { gravando: 'Gravando. Solte para enviar', travado: 'Mãos livres. Toque para enviar', transcrevendo: 'Transcrevendo...', ok: 'Pronto', cancelado: 'Gravação cancelada' };
const BOTOES = { desfazer: 'Desfazer', copiar: 'Copiar' };
const LIMIAR_SOM = 0.004;     // nível (RMS, 0 a 1) a partir do qual o microfone "está ouvindo alguma coisa"
const SEM_SOM_MS = 2000;      // sem som nos primeiros 2 s: avisa

window.marctype.aoMudarEstado(({ estado, msg, botao }) => {
  pilula.dataset.estado = estado;
  texto.textContent = msg || TEXTOS[estado] || '';
  acao.hidden = !botao; acao.dataset.acao = botao || '';
  acao.textContent = BOTOES[botao] || '';
  pilula.classList.toggle('larga', !!botao);
  pilula.classList.remove('oculta');
});
// Escuta o soltar do botão (pointerup) e não só o click: nesta janela sem foco o Windows entrega o soltar do mouse, e o click depende
// de o apertar também chegar. O click fica para quem ativar de outro jeito (teclado, leitor de tela). Uma trava evita disparo duplo.
let ultimaAcao = 0;
function dispararAcao() {
  const agora = performance.now();
  if (!acao.dataset.acao || agora - ultimaAcao < 800) return;
  ultimaAcao = agora;
  window.marctype.acaoBarra(acao.dataset.acao);
}
acao.addEventListener('pointerup', (ev) => { if (ev.button === 0) dispararAcao(); });
acao.addEventListener('click', dispararAcao);

// ---------- gravação ----------
let fluxo = null, fluxoMic = null, ctx = null, analisador = null, fechaFluxo = null;
let atual = null, rec = null, iniciando = Promise.resolve(), fila = Promise.resolve();
const historicoNivel = new Array(30).fill(0);
let rodando = false;

async function abrirFluxo(microfone) {
  clearTimeout(fechaFluxo);
  if (fluxo && fluxoMic === microfone && fluxo.active) return;
  liberarFluxo();
  const audio = { echoCancellation: false, noiseSuppression: true, autoGainControl: true };
  if (microfone) audio.deviceId = { exact: microfone };
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio }); }
  catch (e) { if (!microfone) throw e; fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false } }); }
  fluxoMic = microfone;
  ctx = new AudioContext();
  analisador = ctx.createAnalyser(); analisador.fftSize = 512;
  ctx.createMediaStreamSource(fluxo).connect(analisador);
}

function liberarFluxo() {
  if (fluxo) fluxo.getTracks().forEach((t) => t.stop());
  if (ctx) ctx.close();
  fluxo = ctx = analisador = null;
}
// O microfone fica aberto por 15 s depois de gravar, para a próxima fala não perder o começo.
const agendarFechamento = () => { clearTimeout(fechaFluxo); fechaFluxo = setTimeout(liberarFluxo, 15000); };

// Som curto de "pode falar", tocado só depois que o gravador já está captando.
function bipe() {
  try {
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime, o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.12, t + 0.01); v.gain.linearRampToValueAtTime(0, t + 0.09);
    o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + 0.1);
    performance.mark('bipe');
  } catch {}
}

function desenhar() {
  if (!rodando) return;
  const dados = new Uint8Array(analisador.fftSize);
  analisador.getByteTimeDomainData(dados);
  let soma = 0; for (const v of dados) soma += ((v - 128) / 128) ** 2;
  const rms = Math.sqrt(soma / dados.length);
  const eu = atual;
  if (eu && !eu.ouviuSom && rms > LIMIAR_SOM) { eu.ouviuSom = true; if (eu.avisouSemSom) window.marctype.avisoGravacao(eu.id, 'som'); }
  historicoNivel.push(Math.min(1, rms * 5)); historicoNivel.shift();
  g.clearRect(0, 0, onda.width, onda.height);
  g.fillStyle = '#8c9bff';
  const w = onda.width / historicoNivel.length;
  historicoNivel.forEach((n, i) => {
    const h = Math.max(3, n * onda.height);
    g.beginPath(); g.roundRect(i * w + 1, (onda.height - h) / 2, w - 2, h, 2); g.fill();
  });
  requestAnimationFrame(desenhar);
}

window.marctype.aoIniciar(({ id, microfone, quente, somInicio }) => {
  const eu = { id, quente, cancelado: false, parar: false, t0: 0, ouviuSom: false, avisouSemSom: false, fimEnviado: false, sumiu: false };
  atual = eu;
  fila = Promise.resolve();
  iniciando = (async () => {
    try { await abrirFluxo(microfone); }
    catch { window.marctype.erroGravacao(id, 'Não consegui usar o microfone.'); atual = null; return; }
    if (eu.cancelado) { agendarFechamento(); return; }
    rec = new MediaRecorder(fluxo, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 });
    rec.ondataavailable = (ev) => {
      if (!ev.data.size) return;
      fila = fila.then(async () => window.marctype.enviarPedaco(id, new Uint8Array(await ev.data.arrayBuffer())));
    };
    // Parou por pedido (atalho, Esc, limite) ou sozinho (o microfone sumiu): os dois caminhos acabam aqui.
    rec.onstop = () => aoGravadorParar(eu);
    rec.onerror = () => { eu.sumiu = true; try { if (rec && rec.state !== 'inactive') rec.stop(); else aoGravadorParar(eu); } catch { aoGravadorParar(eu); } };
    fluxo.getAudioTracks().forEach((t) => { t.onended = () => microfoneSumiu(eu); });
    rec.start(500);
    performance.mark('gravador');           // o gravador está captando
    eu.t0 = performance.now();
    historicoNivel.fill(0); rodando = true; desenhar();
    if (somInicio) bipe();
    eu.temporizadorSemSom = setTimeout(() => {
      if (atual === eu && !eu.ouviuSom && !eu.parar) { eu.avisouSemSom = true; window.marctype.avisoGravacao(id, 'sem-som'); }
    }, SEM_SOM_MS);
    if (eu.parar) finalizar(eu);
  })();
});

// O microfone sumiu no meio da gravação: para o gravador e deixa o fim seguir o caminho normal (o que foi captado é transcrito).
function microfoneSumiu(eu) {
  if (atual !== eu || eu.fimEnviado || eu.parar) return;
  eu.sumiu = true;
  if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { aoGravadorParar(eu); } } else aoGravadorParar(eu);
}

async function aoGravadorParar(eu) {
  if (eu.fimEnviado) return;
  eu.fimEnviado = true; rodando = false; clearTimeout(eu.temporizadorSemSom);
  const sozinho = !eu.parar;             // ninguém pediu para parar: o microfone acabou
  if (sozinho) { eu.sumiu = true; window.marctype.avisoGravacao(eu.id, 'perdeu'); }
  rec = null;
  await fila;
  window.marctype.fim(eu.id, performance.now() - eu.t0);
  if (eu.quente && !eu.sumiu) agendarFechamento(); else liberarFluxo();
}

function finalizar(eu) {
  rodando = false; clearTimeout(eu.temporizadorSemSom);
  if (rec && rec.state !== 'inactive') rec.stop(); else aoGravadorParar(eu);
}

window.marctype.aoParar(async () => {
  const eu = atual; if (!eu) return;
  eu.parar = true;
  await iniciando;
  if (rec && atual === eu) finalizar(eu);
});

window.marctype.aoCancelar(async () => {
  const eu = atual; if (!eu) return;
  eu.cancelado = true; atual = null; clearTimeout(eu.temporizadorSemSom);
  await iniciando;
  rodando = false;
  if (rec) { const r = rec; rec = null; r.ondataavailable = null; r.onstop = null; r.stop(); }
  agendarFechamento();
});
