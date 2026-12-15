// Aba "Aulas": gravar o som do computador e acompanhar as aulas. Usa $, el, botao, fmtData e fmtDuracao do app.js.
// Todo texto vindo de fora (título, erro, nome da nota) entra por textContent.
const ESTADOS_AULA = { gravando: 'Gravando', transcrevendo: 'Transcrevendo', pronta: 'Pronta', pendente: 'Pendente' };
const SILENCIO_AVISO_MS = 10000;
let aulaInfo = null;          // { temChave, pasta, idiomas, ativa }
let aulaAtiva = null;         // { id, inicio } enquanto grava
let aulaOcupada = false;      // entre o clique e a resposta
const errosAula = new Map();  // id -> mensagem da última nova tentativa que falhou

const relogio = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };

function mostrarErroAula(msg) { const p = $('aula-erro'); p.hidden = !msg; p.textContent = msg || ''; }

function desenharControles() {
  const grava = !!aulaAtiva;
  $('aula-botao').textContent = grava ? 'Parar e transcrever' : 'Gravar aula';
  $('aula-botao').classList.toggle('parar', grava);
  $('aula-botao').disabled = aulaOcupada;
  $('aula-titulo').disabled = grava; $('aula-idioma').disabled = grava;
  $('aula-vivo').hidden = !grava;
  if (grava) $('aula-tempo').textContent = relogio(Date.now() - aulaAtiva.inicio);
  if (!grava) $('aula-nivel').style.setProperty('--n', '0');
  if (!grava && aulaInfo && !aulaInfo.temChave) mostrarErroAula('Falta a chave da Deepgram (variável DEEPGRAM_API_KEY). Dá para gravar, mas a aula fica Pendente até a chave existir.');
  else if (!aulaOcupada && !$('aula-erro').dataset.fixo) mostrarErroAula('');
}

async function atualizarEstadoAula() {
  aulaInfo = await window.marctype.aulasEstado();
  aulaAtiva = aulaInfo.ativa;
  const sel = $('aula-idioma');
  if (!sel.options.length) {
    for (const [k, v] of Object.entries(aulaInfo.idiomas)) { const o = el('option', '', v); o.value = k; sel.append(o); }
    sel.value = estado.config.idiomaAula;
  }
  desenharControles();
}

function cartaoAula(i) {
  const li = el('li', 'cartao');
  const meta = el('div', 'meta');
  meta.append(el('span', `selo ${i.estado === 'pronta' ? '' : i.estado}`.trim(), ESTADOS_AULA[i.estado] || i.estado), el('span', '', fmtData(i.criadoEm)),
    el('span', '', i.estado === 'gravando' ? 'gravando agora' : fmtDuracao(i.duracaoMs)));
  li.append(meta, el('p', 'aula-nome', i.titulo || 'Aula sem título'));
  if (i.estado === 'pronta' && i.nota) li.append(el('p', 'ajuda', i.temNota ? `Nota: ${i.nota}` : `Nota: ${i.nota} (não está mais na pasta)`));
  if (i.aviso) li.append(el('p', 'ajuda', i.aviso));
  if (i.estado === 'pendente' && i.erro) li.append(el('p', 'motivo', i.erro));
  if (errosAula.has(i.id)) li.append(el('p', 'motivo', `Não deu certo agora: ${errosAula.get(i.id)}`));
  const ocupado = i.estado === 'gravando' || i.estado === 'transcrevendo';
  const acoes = el('div', 'acoes');
  if (i.estado === 'pronta') {
    acoes.append(botao('Abrir nota', async (b) => {
      const r = await window.marctype.aulasAbrirNota(i.id);
      if (!r.ok) { errosAula.set(i.id, r.erro); setTimeout(() => { errosAula.delete(i.id); atualizarAulas(); }, 8000); atualizarAulas(); }
    }, !i.temNota));
  }
  if (i.estado === 'pendente' && !i.semSom) {
    acoes.append(botao('Tentar de novo', async (b) => {
      b.disabled = true; b.textContent = 'Transcrevendo...'; errosAula.delete(i.id);
      const r = await window.marctype.aulasTranscrever(i.id);
      if (r && !r.ok) { errosAula.set(i.id, r.erro || 'erro desconhecido.'); setTimeout(() => { errosAula.delete(i.id); atualizarAulas(); }, 10000); }
      atualizarAulas();
    }, ocupado));
  }
  acoes.append(botao('Apagar', (b) => {
    if (b.dataset.confirma) { window.marctype.aulasApagar(i.id); return; }
    b.dataset.confirma = '1'; b.textContent = 'Apagar o áudio? (a nota fica)'; b.classList.add('confirmar');
    setTimeout(() => { delete b.dataset.confirma; b.textContent = 'Apagar'; b.classList.remove('confirmar'); }, 4000);
  }, ocupado));
  li.append(acoes);
  return li;
}

async function atualizarAulas() {
  const itens = await window.marctype.aulasListar();
  const lista = $('aula-lista'); lista.textContent = '';
  itens.forEach((i) => lista.append(cartaoAula(i)));
  $('aula-vazio').hidden = itens.length > 0;
}

$('aula-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (aulaOcupada) return;
  aulaOcupada = true; desenharControles(); mostrarErroAula('');
  try {
    if (aulaAtiva) { await window.marctype.aulasParar(); }
    else {
      const r = await window.marctype.aulasIniciar($('aula-titulo').value, $('aula-idioma').value);
      if (!r.ok) { mostrarErroAula(r.erro); $('aula-erro').dataset.fixo = '1'; setTimeout(() => { delete $('aula-erro').dataset.fixo; }, 8000); }
      else $('aula-titulo').value = '';
    }
  } catch { mostrarErroAula('Não consegui falar com o gravador. Tente de novo.'); }
  aulaOcupada = false;
  await atualizarEstadoAula(); await atualizarAulas();
});
$('aula-idioma').addEventListener('change', () => { estado.config.idiomaAula = $('aula-idioma').value; salvar(); });

window.marctype.aoMudarAulas(() => { atualizarEstadoAula(); atualizarAulas(); });
window.marctype.aoNivelAula((d) => {
  if (!aulaAtiva || aulaAtiva.id !== d.id) return;
  $('aula-nivel').style.setProperty('--n', String(Math.max(0.02, d.nivel)));
  const s = $('aula-som');
  if (d.som) s.textContent = 'Chegando som';
  else if (!d.somTotal) s.textContent = Date.now() - d.inicio > SILENCIO_AVISO_MS ? 'Nenhum som chegou ainda. Toque o vídeo.' : 'Aguardando som...';
  else s.textContent = d.semSomMs > SILENCIO_AVISO_MS ? `Sem som há ${relogio(d.semSomMs)}` : 'Chegando som';
  s.classList.toggle('sem', !d.som && (d.semSomMs > SILENCIO_AVISO_MS || !d.somTotal));
});
setInterval(() => { if (aulaAtiva) $('aula-tempo').textContent = relogio(Date.now() - aulaAtiva.inicio); }, 1000);
window.aoAbrirAulas = () => { atualizarEstadoAula(); atualizarAulas(); };
// Se o app abrir com uma aula ativa (ou pendente de antes), a lista já aparece pronta quando a aba abrir.
atualizarAulas();
