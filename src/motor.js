// Motor de transcrição (ElevenLabs Scribe). Único módulo que fala com a internet.
// Para trocar de motor, basta outro módulo com a mesma função transcrever().
const URL_API = 'https://api.elevenlabs.io/v1/speech-to-text';
const MIN_AUDIO_MS = 100;
const TEMPO_LIMITE_MS = 60000;

class ErroMotor extends Error {
  constructor(tipo, mensagem, status) { super(mensagem); this.tipo = tipo; this.status = status; }
}

// Termo do dicionário: até 50 caracteres e 5 palavras, sem <>{}[]\
function termoValido(t) {
  return typeof t === 'string' && t.trim().length > 0 && t.trim().length <= 50
    && t.trim().split(/\s+/).length <= 5 && !/[<>{}\[\]\\]/.test(t);
}

function montarFormulario({ audio, nomeArquivo = 'audio.webm', tipo = 'audio/webm', config }) {
  const f = new FormData();
  f.append('model_id', config.modelo || 'scribe_v3');
  if (!config.auto) {
    f.append('language_code', config.principal || 'por');
    // A API recusa idiomas secundários no scribe_v2 (erro 400, comprovado em chamada real): só o v3 aceita.
    if ((config.modelo || 'scribe_v3') !== 'scribe_v2') for (const l of config.secundarios || []) f.append('secondary_language_codes', l);
  }
  f.append('no_verbatim', config.falaLimpa === false ? 'false' : 'true');
  f.append('tag_audio_events', 'false');
  f.append('timestamps_granularity', 'none');
  for (const t of (config.dicionario || []).filter(termoValido)) f.append('keyterms', t.trim());
  f.append('file', new Blob([audio], { type: tipo }), nomeArquivo);
  return f;
}

// Tempo limite da rede: metade da duração do áudio, mas nunca menos que 60 s.
function tempoLimite(duracaoMs) {
  return Math.max(TEMPO_LIMITE_MS, Math.round((Number(duracaoMs) || 0) / 2));
}

// Devolve { texto }. Em falha, lança ErroMotor (tipo: chave | rede | tempo | limite | servidor | recusado).
// O tempo limite cobre o envio, a espera e a leitura da resposta inteira.
async function transcrever({ chave, audio, nomeArquivo, tipo, config, fetchFn = fetch, tempoLimiteMs = TEMPO_LIMITE_MS }) {
  if (!chave) throw new ErroMotor('chave', 'Falta a chave da ElevenLabs. Veja Configurações.');
  const ctl = new AbortController();
  const erroTempo = () => new ErroMotor('tempo', `A transcrição demorou demais (${Math.round(tempoLimiteMs / 1000)} s).`);
  const estourou = new Promise((_, rejeita) => ctl.signal.addEventListener('abort', () => rejeita(erroTempo())));
  estourou.catch(() => {});
  const timer = setTimeout(() => ctl.abort(), tempoLimiteMs);
  try {
    let resp;
    try {
      resp = await Promise.race([fetchFn(URL_API, {
        method: 'POST', headers: { 'xi-api-key': chave },
        body: montarFormulario({ audio, nomeArquivo, tipo, config }), signal: ctl.signal,
      }), estourou]);
    } catch (e) {
      if (e instanceof ErroMotor) throw e;
      if (ctl.signal.aborted) throw erroTempo();
      throw new ErroMotor('rede', 'Sem conexão com a internet.');
    }
    if (resp.status === 401 || resp.status === 403) throw new ErroMotor('chave', 'A chave da ElevenLabs foi recusada.', resp.status);
    if (resp.status === 429) throw new ErroMotor('limite', 'Limite de uso da ElevenLabs atingido. Tente mais tarde.', 429);
    if (resp.status >= 500) throw new ErroMotor('servidor', 'A ElevenLabs está com problema. Tente de novo.', resp.status);
    if (!resp.ok) throw new ErroMotor('recusado', `A ElevenLabs recusou o áudio (código ${resp.status}).`, resp.status);
    let corpo;
    try { corpo = await Promise.race([resp.json(), estourou]); }
    catch (e) {
      if (e instanceof ErroMotor) throw e;
      if (ctl.signal.aborted) throw erroTempo();
      throw new ErroMotor('servidor', 'Resposta inesperada da ElevenLabs.', resp.status);
    }
    return { texto: String(corpo.text || '').trim() };
  } finally { clearTimeout(timer); }
}

module.exports = { transcrever, tempoLimite, termoValido, montarFormulario, ErroMotor, MIN_AUDIO_MS, TEMPO_LIMITE_MS, URL_API };
