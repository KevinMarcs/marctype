// Tela principal: histórico e configurações. Todo texto vindo de fora entra por textContent.
const $ = (id) => document.getElementById(id);
const IDIOMAS = { por: 'Português', eng: 'Inglês', spa: 'Espanhol', fra: 'Francês', deu: 'Alemão', ita: 'Italiano' };
const ESTADOS = { ok: 'Pronto', pendente: 'Pendente', transcrevendo: 'Transcrevendo', gravando: 'Gravando', cancelado: 'Cancelado' };
const errosCartao = new Map();   // id -> mensagem da última tentativa de transcrever de novo que falhou
let estado = null;            // { config, chave, erroAtalho, ... }
let busca = '';

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// ---------- abas ----------
const abas = [$('aba-historico'), $('aba-aulas'), $('aba-config')];
const telas = [$('tela-historico'), $('tela-aulas'), $('tela-config')];
function irPara(i) {
  abas.forEach((a, j) => { a.setAttribute('aria-selected', String(i === j)); a.tabIndex = i === j ? 0 : -1; });
  telas.forEach((t, j) => { t.hidden = i !== j; });
  if (i === 1 && window.aoAbrirAulas) window.aoAbrirAulas();
  if (i === 2) listarMicrofones();
}
abas.forEach((a, i) => {
  a.addEventListener('click', () => irPara(i));
  a.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const j = (i + (e.key === 'ArrowRight' ? 1 : abas.length - 1)) % abas.length; irPara(j); abas[j].focus(); }
  });
});

// ---------- avisos ----------
function mostrarAvisos() {
  const caixa = $('avisos'); caixa.textContent = '';
  if (!estado.chave.tem) caixa.append(el('p', 'aviso', 'Falta a chave da ElevenLabs. Abra Configurações para colocar. As gravações ficam em Pendentes até lá.'));
  if (estado.erroAtalho) caixa.append(el('p', 'aviso erro', `O atalho ${estado.config.atalho} não pôde ser ligado: ${estado.erroAtalho} Escolha outro em Configurações.`));
  if (estado.erroUltimo) caixa.append(el('p', 'aviso erro', `O atalho de colar o último texto (${estado.config.atalhoUltimo}) não pôde ser ligado: ${estado.erroUltimo} Escolha outro em Configurações.`));
  $('dica').textContent = `Segure ${estado.config.atalho} e fale`;
}

// ---------- histórico ----------
const fmtData = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function fmtDuracao(ms) {
  if (ms == null) return 'duração desconhecida';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

function botao(rotulo, aoClicar, desligado = false) {
  const b = el('button', '', rotulo); b.type = 'button'; b.disabled = desligado; b.addEventListener('click', () => aoClicar(b)); return b;
}

function cartao(i) {
  const li = el('li', 'cartao');
  const meta = el('div', 'meta');
  meta.append(el('span', `selo ${i.estado}`, ESTADOS[i.estado] || i.estado), el('span', '', fmtData(i.criadoEm)), el('span', '', fmtDuracao(i.duracaoMs)));
  li.append(meta);
  if (i.texto) li.append(el('p', 'texto', i.texto));
  else if (i.estado === 'ok') li.append(el('p', 'texto sem', 'Nenhuma fala reconhecida.'));
  if (i.estado === 'cancelado') li.append(el('p', 'texto sem', 'Gravação cancelada. O áudio está guardado: use "Transcrever".'));
  if (i.estado === 'pendente' && i.erro) li.append(el('p', 'motivo', i.erro));
  if (errosCartao.has(i.id)) li.append(el('p', 'motivo', `Não deu para transcrever de novo: ${errosCartao.get(i.id)}${i.texto ? ' O texto anterior foi mantido.' : ''}`));

  const acoes = el('div', 'acoes');
  const ocupado = i.estado === 'transcrevendo' || i.estado === 'gravando';
  acoes.append(botao('Ouvir', async (b) => {
    const r = await window.marctype.audio(i.id);
    if (!r) { b.textContent = 'Áudio apagado'; b.disabled = true; return; }
    const url = URL.createObjectURL(new Blob([r.dados], { type: r.tipo }));
    const a = document.createElement('audio'); a.controls = true; a.src = url; a.autoplay = true;
    a.addEventListener('ended', () => URL.revokeObjectURL(url));
    b.replaceWith(a);
  }, !i.audio || ocupado));
  acoes.append(botao('Copiar', async (b) => { if (await window.marctype.copiar(i.id)) { b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar'; }, 1500); } }, !i.texto));
  const rotuloRetranscrever = i.estado === 'pendente' ? 'Tentar de novo' : i.estado === 'cancelado' ? 'Transcrever' : 'Transcrever de novo';
  acoes.append(botao(rotuloRetranscrever, async (b) => {
    b.disabled = true; b.textContent = 'Transcrevendo...'; errosCartao.delete(i.id);
    const r = await window.marctype.retranscrever(i.id);
    if (r && !r.ok) { errosCartao.set(i.id, r.erro || 'erro desconhecido.'); setTimeout(() => { errosCartao.delete(i.id); atualizarHistorico(); }, 10000); }
    atualizarHistorico();
  }, !i.audio || ocupado));
  acoes.append(botao('Apagar', (b) => {
    if (b.dataset.confirma) { window.marctype.apagar(i.id); return; }
    b.dataset.confirma = '1'; b.textContent = 'Apagar mesmo?'; b.classList.add('confirmar');
    setTimeout(() => { delete b.dataset.confirma; b.textContent = 'Apagar'; b.classList.remove('confirmar'); }, 4000);
  }, ocupado));
  li.append(acoes);
  return li;
}

async function atualizarHistorico() {
  const itens = await window.marctype.listar(busca);
  const lista = $('lista'); lista.textContent = '';
  itens.forEach((i) => lista.append(cartao(i)));
  const vazio = $('vazio');
  vazio.hidden = itens.length > 0;
  if (!itens.length) vazio.textContent = busca ? 'Nada encontrado com essa busca.' : `Nada por aqui ainda. Segure ${estado.config.atalho}, fale e solte.`;
  $('tentar-todos').hidden = !itens.some((i) => i.estado === 'pendente' && i.audio);
}

$('busca').addEventListener('input', (e) => { busca = e.target.value; atualizarHistorico(); });
$('tentar-todos').addEventListener('click', async (e) => { e.target.disabled = true; await window.marctype.tentarTodos(); e.target.disabled = false; });
window.marctype.aoMudarHistorico(atualizarHistorico);

// ---------- configurações ----------
let microfonesCarregados = false;
async function listarMicrofones() {
  const sel = $('microfone');
  try {
    // Abre e fecha o microfone num instante, só para o Windows liberar os nomes dos aparelhos.
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true }); tmp.getTracks().forEach((t) => t.stop());
  } catch {}
  const aparelhos = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
  sel.textContent = '';
  const padrao = el('option', '', 'Padrão do Windows'); padrao.value = ''; sel.append(padrao);
  aparelhos.forEach((d) => { const o = el('option', '', d.label || 'Microfone'); o.value = d.deviceId; sel.append(o); });
  sel.value = [...sel.options].some((o) => o.value === estado.config.microfone) ? estado.config.microfone : '';
  microfonesCarregados = true;
}

function preencher() {
  const c = estado.config;
  $('atalho-atual').textContent = c.atalho; $('atalho-ultimo').textContent = c.atalhoUltimo || 'Desligado'; $('som-inicio').checked = c.somInicio;
  $('modo-idioma').value = c.idiomas.auto ? 'auto' : 'lista';
  $('bloco-idiomas').hidden = c.idiomas.auto;
  const p = $('principal'); p.textContent = '';
  for (const [k, v] of Object.entries(IDIOMAS)) { const o = el('option', '', v); o.value = k; p.append(o); }
  p.value = c.idiomas.principal;
  desenharSecundarios();
  $('modelo').value = c.modelo; $('fala-limpa').checked = c.falaLimpa; $('iniciar-windows').checked = c.iniciarComWindows;
  $('dias').value = c.apagarAudiosDias; $('dicionario').value = c.dicionario.join('\n');
  $('versao').textContent = `MarcType ${estado.versao}`;
  $('pasta-aulas').textContent = c.pastaAulas;
  $('estado-chave-aula').textContent = estado.chaveAula.tem ? 'Chave da Deepgram encontrada na variável de ambiente DEEPGRAM_API_KEY.' : 'Falta a variável de ambiente DEEPGRAM_API_KEY (chave da Deepgram). Sem ela as aulas ficam Pendentes.';
  const k = estado.chave;
  $('estado-chave').textContent = k.tem ? (k.origem === 'campo' ? 'Chave guardada neste computador (cifrada).' : 'Chave encontrada na variável de ambiente ELEVENLABS_API_KEY.') : 'Nenhuma chave encontrada.';
  $('remover-chave').hidden = k.origem !== 'campo';
  $('guardar-chave').disabled = !estado.cifraDisponivel;
}

function desenharSecundarios() {
  const principal = $('principal').value; const caixa = $('secundarios'); caixa.textContent = '';
  for (const [k, v] of Object.entries(IDIOMAS)) {
    if (k === principal) continue;
    const l = el('label'); const c = document.createElement('input'); c.type = 'checkbox'; c.value = k;
    c.checked = estado.config.idiomas.secundarios.includes(k); c.addEventListener('change', salvar);
    l.append(c, ' ', v); caixa.append(l);
  }
}

const termoValido = (t) => t.length > 0 && t.length <= 50 && t.split(/\s+/).length <= 5 && !/[<>{}\[\]\\]/.test(t);
let temporizadorSalvo;
async function salvar() {
  const linhas = $('dicionario').value.split('\n').map((s) => s.trim()).filter(Boolean);
  const ruins = linhas.filter((t) => !termoValido(t));
  $('erro-dicionario').hidden = !ruins.length;
  if (ruins.length) $('erro-dicionario').textContent = `Termo não aceito (será ignorado): ${ruins.slice(0, 3).join(' | ')}`;
  const c = {
    atalho: estado.config.atalho, atalhoUltimo: estado.config.atalhoUltimo, somInicio: $('som-inicio').checked, microfone: $('microfone').value,
    idiomas: { auto: $('modo-idioma').value === 'auto', principal: $('principal').value, secundarios: [...$('secundarios').querySelectorAll('input:checked')].map((x) => x.value) },
    modelo: $('modelo').value, falaLimpa: $('fala-limpa').checked, iniciarComWindows: $('iniciar-windows').checked,
    apagarAudiosDias: Number($('dias').value) || 0, dicionario: linhas.filter(termoValido),
    pastaAulas: estado.config.pastaAulas, idiomaAula: estado.config.idiomaAula,
  };
  estado = await window.marctype.salvarConfig(c);
  mostrarAvisos(); preencherAtalhos();
  $('salvo').textContent = estado.aviso || 'Salvo.'; clearTimeout(temporizadorSalvo); temporizadorSalvo = setTimeout(() => { $('salvo').textContent = ''; }, 1800);
}

$('modo-idioma').addEventListener('change', () => { $('bloco-idiomas').hidden = $('modo-idioma').value === 'auto'; salvar(); });
$('principal').addEventListener('change', () => { estado.config.idiomas.secundarios = [...$('secundarios').querySelectorAll('input:checked')].map((x) => x.value); desenharSecundarios(); salvar(); });
for (const id of ['microfone', 'modelo', 'fala-limpa', 'iniciar-windows', 'som-inicio']) $(id).addEventListener('change', salvar);
$('dias').addEventListener('change', salvar);
$('dicionario').addEventListener('change', salvar);
$('form').addEventListener('submit', (e) => e.preventDefault());

// Captura de atalho (gravar e colar o último texto): modificador + tecla.
const NOMES_TECLA = { Space: 'Space' };
function preencherAtalhos() { $('atalho-atual').textContent = estado.config.atalho; $('atalho-ultimo').textContent = estado.config.atalhoUltimo || 'Desligado'; }
function capturar(idTecla, campo, outro) {
  const k = $(idTecla); const antes = k.textContent;
  window.marctype.pausarAtalho().then((pausou) => {
    if (!pausou) { $('salvo').textContent = 'Termine a gravação antes de mudar o atalho.'; clearTimeout(temporizadorSalvo); temporizadorSalvo = setTimeout(() => { $('salvo').textContent = ''; }, 3500); return; }
    k.textContent = 'Aperte a combinação...'; k.classList.add('captando');
    const fim = () => { window.removeEventListener('keydown', ouvir, true); k.classList.remove('captando'); window.marctype.retomarAtalho(); };
    function ouvir(e) {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { fim(); k.textContent = antes; return; }
      let tecla = null;
      if (/^Key[A-Z]$/.test(e.code)) tecla = e.code.slice(3);
      else if (/^Digit[0-9]$/.test(e.code)) tecla = e.code.slice(5);
      else if (/^F([1-9]|1[0-2])$/.test(e.code)) tecla = e.code;
      else if (NOMES_TECLA[e.code]) tecla = NOMES_TECLA[e.code];
      if (!tecla) return;
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
      if (!mods.length) { k.textContent = 'Use também Alt, Ctrl ou Shift'; return; }
      const combo = [...mods, tecla].join('+');
      if (combo.toLowerCase() === String(estado.config[outro]).toLowerCase()) { k.textContent = 'Esse já é o outro atalho'; return; }
      fim();
      estado.config[campo] = combo;
      salvar().then(() => { k.textContent = estado.config[campo] || 'Desligado'; });
    }
    window.addEventListener('keydown', ouvir, true);
  });
}
$('mudar-atalho').addEventListener('click', () => capturar('atalho-atual', 'atalho', 'atalhoUltimo'));
$('mudar-ultimo').addEventListener('click', () => capturar('atalho-ultimo', 'atalhoUltimo', 'atalho'));

$('guardar-chave').addEventListener('click', async () => {
  const campo = $('chave');
  try { estado = await window.marctype.salvarChave(campo.value); campo.value = ''; preencher(); mostrarAvisos(); atualizarHistorico(); }
  catch (e) { $('estado-chave').textContent = 'A chave parece incompleta. Confira e cole de novo.'; }
});
$('mudar-pasta').addEventListener('click', async () => { estado = await window.marctype.aulasEscolherPasta(); preencher(); });
$('remover-chave').addEventListener('click', async () => { estado = await window.marctype.apagarChave(); preencher(); mostrarAvisos(); });

(async () => {
  estado = await window.marctype.config();
  preencher(); mostrarAvisos(); atualizarHistorico();
})();
