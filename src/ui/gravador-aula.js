// Janela oculta que grava o som do computador (loopback) para a função "Gravar aula". Nunca aparece.
// Quem manda é o processo principal: chama aulaIniciar() e aulaParar() (com gesto do usuário, que o getDisplayMedia exige).
// Os pedaços de áudio seguem para o processo principal, que os anexa em ordem a um arquivo só.
const NIVEL_MIN = 0.0005;     // RMS (0 a 1) a partir do qual há som
const ENVIA_NIVEL_MS = 250;   // o nível vai para a tela uns 4 vezes por segundo
let atual = null;

async function assinaturaSaida() {
  try {
    const d = (await navigator.mediaDevices.enumerateDevices()).find((x) => x.kind === 'audiooutput' && x.deviceId === 'default');
    return d ? `${d.groupId}|${d.label}` : '';
  } catch { return ''; }
}

window.aulaIniciar = async (id, parte) => {
  if (atual) return { ok: false, erro: 'Já há uma captura em andamento.' };
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { width: 2, height: 2, frameRate: 1 },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) { return { ok: false, erro: `Não consegui capturar o som do computador (${e.name}).` }; }
  stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
  const faixa = stream.getAudioTracks()[0];
  if (!faixa) { stream.getTracks().forEach((t) => t.stop()); return { ok: false, erro: 'O Windows não entregou o som do computador.' }; }
  const c = { id, parte, faixa, seq: 0, som: false, fila: Promise.resolve(), t0: performance.now(), fimT: 0 };
  try {
    c.ctx = new AudioContext();
    if (c.ctx.state !== 'running') await c.ctx.resume();
    c.analisador = c.ctx.createAnalyser(); c.analisador.fftSize = 2048;
    c.ctx.createMediaStreamSource(new MediaStream([faixa])).connect(c.analisador);
    c.rec = new MediaRecorder(new MediaStream([faixa]), { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 48000 });
  } catch (e) { faixa.stop(); try { c.ctx && c.ctx.close(); } catch {} return { ok: false, erro: `Não consegui preparar a gravação (${e.name}).` }; }
  c.parada = new Promise((res) => { c.rec.onstop = () => { c.fimT = performance.now(); res(); }; });
  c.rec.ondataavailable = (ev) => {
    if (!ev.data.size) return;
    c.fila = c.fila.then(async () => { window.marctype.aulaPedaco(id, parte, c.seq++, new Uint8Array(await ev.data.arrayBuffer())); });
  };
  c.rec.onerror = () => window.marctype.aulaSaida(id, parte, 'erro');
  faixa.onended = () => window.marctype.aulaSaida(id, parte, 'ended');   // a saída de áudio mudou ou sumiu
  c.sigSaida = await assinaturaSaida();
  c.aoMudarDispositivos = async () => {
    const sig = await assinaturaSaida();
    if (atual === c && sig !== c.sigSaida) { c.sigSaida = sig; window.marctype.aulaSaida(id, parte, 'devicechange'); }
  };
  navigator.mediaDevices.addEventListener('devicechange', c.aoMudarDispositivos);
  // Medidor por setInterval (esta janela nunca é mostrada, então não há quadros de animação).
  const dados = new Float32Array(c.analisador.fftSize);
  let pico = 0, n = 0;
  c.timer = setInterval(() => {
    c.analisador.getFloatTimeDomainData(dados);
    let soma = 0; for (const v of dados) soma += v * v;
    pico = Math.max(pico, Math.sqrt(soma / dados.length));
    if (++n < ENVIA_NIVEL_MS / 50) return;
    if (pico > NIVEL_MIN) c.som = true;
    window.marctype.aulaNivel(id, parte, Math.min(1, pico * 5), pico > NIVEL_MIN);
    pico = 0; n = 0;
  }, 50);
  atual = c;
  c.rec.start(3000);
  return { ok: true, contexto: c.ctx.state, config: faixa.getSettings().deviceId ? 'dispositivo' : 'padrao' };
};

window.aulaParar = async () => {
  const c = atual; if (!c) return { ok: true, vazio: true };
  clearInterval(c.timer);
  navigator.mediaDevices.removeEventListener('devicechange', c.aoMudarDispositivos);
  soltarEventos(c);
  if (c.rec.state !== 'inactive') { try { c.rec.stop(); } catch {} }
  await c.parada; await c.fila;
  c.faixa.stop(); try { await c.ctx.close(); } catch {}
  atual = null;
  return { ok: true, duracaoMs: Math.round(c.fimT - c.t0), som: c.som, pedacos: c.seq };
};
function soltarEventos(c) { c.faixa.onended = null; c.rec.onerror = null; }

