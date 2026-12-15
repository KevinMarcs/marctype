// Motor das aulas (Deepgram). Fala com a internet só para transcrever o áudio inteiro de uma parte da aula.
const { ErroMotor, termoValido } = require('./motor');

const URL_API = 'https://api.deepgram.com/v1/listen';
const TEMPO_MIN_MS = 180000;   // mínimo generoso: internet lenta de envio
const IDIOMAS = { 'pt-BR': 'Português', en: 'Inglês', es: 'Espanhol' };
const IDIOMA_PADRAO = 'pt-BR';

// Endereço da chamada. O dicionário pessoal vai como keyterm repetido (só os termos válidos).
function montarURL({ idioma = IDIOMA_PADRAO, dicionario = [] } = {}) {
  const u = new URL(URL_API);
  u.searchParams.set('model', 'nova-3');
  u.searchParams.set('language', IDIOMAS[idioma] ? idioma : IDIOMA_PADRAO);
  u.searchParams.set('smart_format', 'true');
  u.searchParams.set('paragraphs', 'true');
  u.searchParams.set('mip_opt_out', 'true');
  for (const t of dicionario.filter(termoValido)) u.searchParams.append('keyterm', t.trim());
  return u.toString();
}

// Tempo limite proporcional à duração e ao tamanho do arquivo (envio lento), nunca menos que 3 min.
function tempoLimite(duracaoMs, bytes = 0) {
  return Math.max(TEMPO_MIN_MS, Math.round((Number(duracaoMs) || 0) / 3), Math.round((Number(bytes) || 0) / 20000 * 1000));
}

// Resposta da Deepgram -> { paragrafos: [{ inicio (s), texto }], duracaoSeg }
function lerResposta(corpo) {
  const alt = corpo && corpo.results && corpo.results.channels && corpo.results.channels[0] && corpo.results.channels[0].alternatives && corpo.results.channels[0].alternatives[0];
  if (!alt) throw new ErroMotor('servidor', 'Resposta inesperada da Deepgram.');
  const duracaoSeg = Number(corpo.metadata && corpo.metadata.duration) || null;
  const lista = alt.paragraphs && Array.isArray(alt.paragraphs.paragraphs) ? alt.paragraphs.paragraphs : null;
  let paragrafos = [];
  if (lista) {
    paragrafos = lista.map((p) => ({ inicio: Number(p.start) || 0, texto: (p.sentences || []).map((s) => String(s.text || '').trim()).filter(Boolean).join(' ') }))
      .filter((p) => p.texto);
  } else if (String(alt.transcript || '').trim()) {
    paragrafos = [{ inicio: 0, texto: String(alt.transcript).trim() }];
  }
  return { paragrafos, duracaoSeg };
}

// Em falha, lança ErroMotor (tipo: chave | rede | tempo | limite | servidor | recusado). O tempo limite cobre envio, espera e resposta.
async function transcrever({ chave, audio, idioma, dicionario = [], tempoLimiteMs = TEMPO_MIN_MS, fetchFn = fetch }) {
  if (!chave) throw new ErroMotor('chave', 'Falta a chave da Deepgram (variável DEEPGRAM_API_KEY).');
  const ctl = new AbortController();
  const erroTempo = () => new ErroMotor('tempo', `A transcrição demorou demais (${Math.round(tempoLimiteMs / 60000)} min).`);
  const estourou = new Promise((_, rejeita) => ctl.signal.addEventListener('abort', () => rejeita(erroTempo())));
  estourou.catch(() => {});
  const timer = setTimeout(() => ctl.abort(), tempoLimiteMs);
  try {
    let resp;
    try {
      resp = await Promise.race([fetchFn(montarURL({ idioma, dicionario }), {
        method: 'POST', headers: { Authorization: `Token ${chave}`, 'Content-Type': 'audio/webm' }, body: audio, signal: ctl.signal,
      }), estourou]);
    } catch (e) {
      if (e instanceof ErroMotor) throw e;
      if (ctl.signal.aborted) throw erroTempo();
      throw new ErroMotor('rede', 'Sem conexão com a internet.');
    }
    if (resp.status === 401 || resp.status === 403) throw new ErroMotor('chave', 'A chave da Deepgram foi recusada.', resp.status);
    if (resp.status === 402) throw new ErroMotor('limite', 'A conta da Deepgram está sem crédito.', 402);
    if (resp.status === 429) throw new ErroMotor('limite', 'Limite de uso da Deepgram atingido. Tente mais tarde.', 429);
    if (resp.status >= 500) throw new ErroMotor('servidor', 'A Deepgram está com problema. Tente de novo.', resp.status);
    if (!resp.ok) throw new ErroMotor('recusado', `A Deepgram recusou o áudio (código ${resp.status}).`, resp.status);
    let corpo;
    try { corpo = await Promise.race([resp.json(), estourou]); }
    catch (e) {
      if (e instanceof ErroMotor) throw e;
      if (ctl.signal.aborted) throw erroTempo();
      throw new ErroMotor('servidor', 'Resposta inesperada da Deepgram.', resp.status);
    }
    return lerResposta(corpo);
  } finally { clearTimeout(timer); }
}

module.exports = { transcrever, montarURL, tempoLimite, lerResposta, IDIOMAS, IDIOMA_PADRAO, URL_API, TEMPO_MIN_MS };
