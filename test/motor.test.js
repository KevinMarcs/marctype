const test = require('node:test');
const assert = require('node:assert');
const { transcrever, termoValido, montarFormulario, ErroMotor, URL_API } = require('../src/motor');

const cfg = { modelo: 'scribe_v3', auto: false, principal: 'por', secundarios: ['eng', 'spa'], falaLimpa: true, dicionario: [] };
const audio = Buffer.from('RIFFfake');
function falso(status, corpo, captura = {}) {
  return async (url, init) => {
    captura.url = url; captura.init = init;
    return { status, ok: status >= 200 && status < 300, json: async () => corpo };
  };
}

test('envia os campos da especificação, com idiomas secundários repetidos', async () => {
  const c = {};
  const r = await transcrever({ chave: 'k-teste', audio, config: cfg, fetchFn: falso(200, { text: ' Olá mundo ' }, c) });
  assert.strictEqual(r.texto, 'Olá mundo');
  assert.strictEqual(c.url, URL_API);
  assert.strictEqual(c.init.method, 'POST');
  assert.strictEqual(c.init.headers['xi-api-key'], 'k-teste');
  const f = c.init.body;
  assert.strictEqual(f.get('model_id'), 'scribe_v3');
  assert.strictEqual(f.get('language_code'), 'por');
  assert.deepStrictEqual(f.getAll('secondary_language_codes'), ['eng', 'spa']);
  assert.strictEqual(f.get('no_verbatim'), 'true');
  assert.strictEqual(f.get('tag_audio_events'), 'false');
  assert.strictEqual(f.get('timestamps_granularity'), 'none');
  assert.strictEqual(f.getAll('keyterms').length, 0);
  assert.ok(f.get('file') instanceof Blob);
});

test('dicionário vira keyterms; termos inválidos são descartados', async () => {
  const c = {};
  const longo = 'x'.repeat(51);
  await transcrever({ chave: 'k', audio, fetchFn: falso(200, { text: 'a' }, c),
    config: { ...cfg, dicionario: ['Maria Silva', 'Porto Alegre', 'a b c d e f', longo, 'com<tag>'] } });
  assert.deepStrictEqual(c.init.body.getAll('keyterms'), ['Maria Silva', 'Porto Alegre']);
});

test('modo Automático não manda idioma; fala limpa desligada manda no_verbatim=false', async () => {
  const c = {};
  await transcrever({ chave: 'k', audio, fetchFn: falso(200, { text: 'a' }, c), config: { ...cfg, auto: true, falaLimpa: false } });
  assert.strictEqual(c.init.body.get('language_code'), null);
  assert.strictEqual(c.init.body.getAll('secondary_language_codes').length, 0);
  assert.strictEqual(c.init.body.get('no_verbatim'), 'false');
});

test('termoValido segue as regras da ElevenLabs', () => {
  assert.ok(termoValido('Acme Corp'));
  assert.ok(!termoValido(''));
  assert.ok(!termoValido('um dois três quatro cinco seis'));
  assert.ok(!termoValido('a\\b'));
  assert.ok(termoValido('x'.repeat(50)));
  assert.ok(!termoValido('x'.repeat(51)));
});

test('classes de erro', async () => {
  const tenta = (fetchFn, extra = {}) => transcrever({ chave: 'k', audio, config: cfg, fetchFn, ...extra }).then(() => null, (e) => e);
  assert.strictEqual((await tenta(falso(401, {}))).tipo, 'chave');
  assert.strictEqual((await tenta(falso(429, {}))).tipo, 'limite');
  assert.strictEqual((await tenta(falso(503, {}))).tipo, 'servidor');
  assert.strictEqual((await tenta(falso(422, {}))).tipo, 'recusado');
  const rede = await tenta(async () => { throw new TypeError('fetch failed'); });
  assert.ok(rede instanceof ErroMotor); assert.strictEqual(rede.tipo, 'rede');
  const semChave = await transcrever({ chave: '', audio, config: cfg, fetchFn: falso(200, {}) }).catch((e) => e);
  assert.strictEqual(semChave.tipo, 'chave');
});

test('tempo limite aborta a requisição', async () => {
  const pendurado = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abortado'))));
  const e = await transcrever({ chave: 'k', audio, config: cfg, fetchFn: pendurado, tempoLimiteMs: 30 }).catch((x) => x);
  assert.strictEqual(e.tipo, 'tempo');
});

test('a chave não aparece na mensagem de erro', async () => {
  const e = await transcrever({ chave: 'SEGREDO-123', audio, config: cfg, fetchFn: falso(401, {}) }).catch((x) => x);
  assert.ok(!e.message.includes('SEGREDO-123'));
});

// ---- tempo limite (rodada 1.1.0) ----
const { tempoLimite, TEMPO_LIMITE_MS } = require('../src/motor');

test('tempo limite: mínimo de 60 s e cresce com a duração do áudio', () => {
  assert.strictEqual(tempoLimite(0), 60000);
  assert.strictEqual(tempoLimite(null), 60000);
  assert.strictEqual(tempoLimite(100000), 60000);
  assert.strictEqual(tempoLimite(120000), 60000);
  assert.strictEqual(tempoLimite(10 * 60000), 300000);
  assert.strictEqual(tempoLimite(20 * 60000), 600000);
  assert.strictEqual(TEMPO_LIMITE_MS, 60000);
});

test('tempo limite: resposta que começa mas nunca termina de chegar também estoura', async () => {
  const fetchLento = async () => ({ status: 200, ok: true, json: () => new Promise(() => {}) }); // corpo que trava
  const t0 = Date.now();
  await assert.rejects(
    transcrever({ chave: 'k', audio, config: cfg, fetchFn: fetchLento, tempoLimiteMs: 150 }),
    (e) => e instanceof ErroMotor && e.tipo === 'tempo',
  );
  assert.ok(Date.now() - t0 < 2000);
});

test('tempo limite: o envio que nunca responde estoura mesmo se o fetch ignorar o sinal', async () => {
  const fetchMudo = () => new Promise(() => {});
  await assert.rejects(
    transcrever({ chave: 'k', audio, config: cfg, fetchFn: fetchMudo, tempoLimiteMs: 100 }),
    (e) => e.tipo === 'tempo' && /demorou/.test(e.message),
  );
});

test('tempo limite: resposta rápida não é cortada', async () => {
  const r = await transcrever({ chave: 'k', audio, config: cfg, fetchFn: falso(200, { text: 'oi' }), tempoLimiteMs: 5000 });
  assert.strictEqual(r.texto, 'oi');
});

test('corpo que não é JSON vira erro do servidor, não de tempo', async () => {
  const quebrado = async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError('x'); } });
  await assert.rejects(transcrever({ chave: 'k', audio, config: cfg, fetchFn: quebrado }), (e) => e.tipo === 'servidor');
});

test('scribe_v2 não leva idiomas secundários (a API recusa com erro 400)', () => {
  const f = montarFormulario({ audio, config: { ...cfg, modelo: 'scribe_v2' } });
  assert.strictEqual(f.get('model_id'), 'scribe_v2');
  assert.strictEqual(f.get('language_code'), 'por');
  assert.strictEqual(f.getAll('secondary_language_codes').length, 0);
});
