const test = require('node:test');
const assert = require('node:assert');
const m = require('../src/motor-aula');
const { ErroMotor } = require('../src/motor');

const audio = Buffer.from('webm-falso');
const resposta = (paragrafos, duration = 12.5) => ({ metadata: { duration }, results: { channels: [{ alternatives: [{ transcript: 'x', paragraphs: { paragraphs: paragrafos } }] }] } });
const falso = (status, corpo, c = {}) => async (url, init) => { c.url = url; c.init = init; return { status, ok: status >= 200 && status < 300, json: async () => corpo }; };

test('chamada: endereço, cabeçalhos e corpo conforme combinado', async () => {
  const c = {};
  const r = await m.transcrever({ chave: 'k-teste', audio, idioma: 'en', fetchFn: falso(200, resposta([{ start: 0, sentences: [{ text: 'Hello.' }, { text: 'World.' }] }, { start: 7.2, sentences: [{ text: 'Again.' }] }]), c) });
  const u = new URL(c.url);
  assert.strictEqual(u.origin + u.pathname, 'https://api.deepgram.com/v1/listen');
  assert.strictEqual(u.searchParams.get('model'), 'nova-3'); assert.strictEqual(u.searchParams.get('language'), 'en');
  for (const k of ['smart_format', 'paragraphs', 'mip_opt_out']) assert.strictEqual(u.searchParams.get(k), 'true');
  assert.strictEqual(c.init.method, 'POST'); assert.strictEqual(c.init.headers.Authorization, 'Token k-teste');
  assert.strictEqual(c.init.headers['Content-Type'], 'audio/webm'); assert.strictEqual(c.init.body, audio);
  assert.deepStrictEqual(r, { paragrafos: [{ inicio: 0, texto: 'Hello. World.' }, { inicio: 7.2, texto: 'Again.' }], duracaoSeg: 12.5 });
});

test('idioma desconhecido cai em pt-BR; dicionário vira keyterm repetido (só termos válidos)', () => {
  const u = new URL(m.montarURL({ idioma: 'fr', dicionario: ['Maria Silva', 'Porto Alegre', 'com<tag>', 'x'.repeat(51), ''] }));
  assert.strictEqual(u.searchParams.get('language'), 'pt-BR');
  assert.deepStrictEqual(u.searchParams.getAll('keyterm'), ['Maria Silva', 'Porto Alegre']);
  assert.deepStrictEqual(Object.keys(m.IDIOMAS), ['pt-BR', 'en', 'es']);
});

test('sem parágrafos usa o transcript; sem nada devolve lista vazia; resposta torta é erro', () => {
  assert.deepStrictEqual(m.lerResposta({ results: { channels: [{ alternatives: [{ transcript: ' texto solto ' }] }] } }).paragrafos, [{ inicio: 0, texto: 'texto solto' }]);
  assert.deepStrictEqual(m.lerResposta(resposta([])).paragrafos, []);
  assert.throws(() => m.lerResposta({}), (e) => e instanceof ErroMotor && e.tipo === 'servidor');
});

test('erros tipados', async () => {
  const tenta = (status, fetchFn) => m.transcrever({ chave: 'k', audio, fetchFn: fetchFn || falso(status, {}) }).then(() => null, (e) => e);
  assert.strictEqual((await m.transcrever({ chave: '', audio }).catch((e) => e)).tipo, 'chave');
  assert.strictEqual((await tenta(401)).tipo, 'chave');
  assert.strictEqual((await tenta(403)).tipo, 'chave');
  assert.strictEqual((await tenta(402)).tipo, 'limite');
  assert.strictEqual((await tenta(429)).tipo, 'limite');
  assert.strictEqual((await tenta(503)).tipo, 'servidor');
  assert.strictEqual((await tenta(400)).tipo, 'recusado');
  assert.strictEqual((await tenta(0, async () => { throw new TypeError('fetch failed'); })).tipo, 'rede');
  const torta = await m.transcrever({ chave: 'k', audio, fetchFn: async () => ({ status: 200, ok: true, json: async () => { throw new Error('x'); } }) }).catch((e) => e);
  assert.strictEqual(torta.tipo, 'servidor');
});

test('tempo limite estoura como erro de tempo', async () => {
  const e = await m.transcrever({ chave: 'k', audio, tempoLimiteMs: 30, fetchFn: (u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('abortado')))) }).catch((x) => x);
  assert.ok(e instanceof ErroMotor); assert.strictEqual(e.tipo, 'tempo');
});

test('tempo limite é proporcional e nunca menor que 3 min', () => {
  assert.strictEqual(m.tempoLimite(60000, 1000), 180000);
  assert.strictEqual(m.tempoLimite(5 * 3600 * 1000, 1000), 6000000);
  assert.ok(m.tempoLimite(1000, 100 * 1024 * 1024) > 180000);
});
