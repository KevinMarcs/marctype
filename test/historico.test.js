const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const historico = require('../src/historico');
const config = require('../src/config');
const BASE_TMP = path.join(__dirname, '..', '.cache', 'tmp'); fs.mkdirSync(BASE_TMP, { recursive: true });

const pasta = () => fs.mkdtempSync(path.join(BASE_TMP, 'marctype-teste-'));

test('criar, atualizar, listar (mais novo primeiro) e remover', () => {
  const h = historico.abrir(pasta());
  const a = h.criar({ criadoEm: '2026-01-01T10:00:00.000Z' });
  const b = h.criar({ criadoEm: '2026-01-02T10:00:00.000Z' });
  h.atualizar(a.id, { estado: 'ok', texto: 'oi' });
  assert.deepStrictEqual(h.listar().map((i) => i.id), [b.id, a.id]);
  assert.strictEqual(h.obter(a.id).texto, 'oi');
  assert.ok(h.remover(a.id)); assert.strictEqual(h.obter(a.id), null);
});

test('persiste em disco e reabre; sem arquivo temporário sobrando', () => {
  const p = pasta();
  const h = historico.abrir(p); const a = h.criar(); h.atualizar(a.id, { texto: 'guardado' });
  assert.strictEqual(historico.abrir(p).obter(a.id).texto, 'guardado');
  assert.deepStrictEqual(fs.readdirSync(p).filter((f) => f.endsWith('.tmp')), []);
});

test('arquivo estragado: guarda cópia e começa vazio', () => {
  const p = pasta(); fs.writeFileSync(path.join(p, 'historico.json'), '{ quebrado');
  const h = historico.abrir(p);
  assert.strictEqual(h.listar().length, 0);
  assert.ok(fs.readdirSync(p).some((f) => f.includes('estragado')));
});

test('recuperação: gravação interrompida com áudio vira Pendente; sem áudio some; .part solto vira Pendente', () => {
  const p = pasta(); const h = historico.abrir(p);
  const comAudio = h.criar(); fs.writeFileSync(h.caminhoParte(comAudio.id), Buffer.from('dados'));
  const vazio = h.criar(); fs.writeFileSync(h.caminhoParte(vazio.id), Buffer.alloc(0));
  const transc = h.criar(); const nome = `${transc.id}.webm`;
  fs.writeFileSync(h.caminhoAudio(nome), 'x'); h.atualizar(transc.id, { estado: 'transcrevendo', audio: nome });
  fs.writeFileSync(path.join(h.pastaAudio, 'solto-1.part'), Buffer.from('abc'));
  const h2 = historico.abrir(p);
  assert.strictEqual(h2.recuperar(), 4);
  assert.strictEqual(h2.obter(comAudio.id).estado, 'pendente');
  assert.ok(fs.existsSync(h2.caminhoAudio(h2.obter(comAudio.id).audio)));
  assert.strictEqual(h2.obter(vazio.id), null);
  assert.strictEqual(h2.obter(transc.id).estado, 'pendente');
  assert.strictEqual(h2.obter('solto-1').estado, 'pendente');
  assert.strictEqual(h2.listar().length, 3);
});

test('limpeza de áudios: só itens ok e antigos; o texto fica; pendente nunca perde o áudio', () => {
  const h = historico.abrir(pasta());
  const mk = (estado, criadoEm) => { const i = h.criar({ criadoEm, estado, texto: 't' }); const n = `${i.id}.webm`; fs.writeFileSync(h.caminhoAudio(n), 'x'); h.atualizar(i.id, { audio: n }); return i.id; };
  const velho = mk('ok', '2026-01-01T00:00:00Z'), novo = mk('ok', '2026-12-10T00:00:00Z'), pend = mk('pendente', '2026-01-01T00:00:00Z');
  assert.strictEqual(h.limparAudiosAntigos(30, Date.parse('2026-12-12T00:00:00Z')), 1);
  assert.strictEqual(h.obter(velho).audio, null); assert.strictEqual(h.obter(velho).texto, 't');
  assert.ok(h.obter(novo).audio); assert.ok(h.obter(pend).audio);
  assert.strictEqual(h.limparAudiosAntigos(0), 0);
});

test('configuração: valores inválidos voltam ao padrão; chave cifrada fica fora do JSON em texto claro', async () => {
  const s = config.sanitizar({ atalho: 'rm -rf', modelo: 'x', apagarAudiosDias: -3, idiomas: { principal: 'por', secundarios: ['por', 'eng', 'zzz'] }, dicionario: ['ok', 'a<b'] });
  assert.strictEqual(s.atalho, 'Alt+1'); assert.strictEqual(s.modelo, 'scribe_v3'); assert.strictEqual(s.apagarAudiosDias, 30);
  assert.deepStrictEqual(s.idiomas.secundarios, ['eng']); assert.deepStrictEqual(s.dicionario, ['ok']);
  const p = pasta();
  const cifra = { disponivel: async () => true, cifrar: async (t) => Buffer.from([...t].reverse().join('')).toString('base64'), decifrar: async (b) => [...Buffer.from(b, 'base64').toString()].reverse().join('') };
  const c = config.abrir(p, cifra);
  await c.guardarChave('SEGREDO-ABC');
  const bruto = fs.readFileSync(path.join(p, 'config.json'), 'utf8');
  assert.ok(!bruto.includes('SEGREDO-ABC'));
  const reaberta = config.abrir(p, cifra); await reaberta.iniciar();
  assert.deepStrictEqual(reaberta.chave('amb'), { valor: 'SEGREDO-ABC', origem: 'campo' });
  reaberta.apagarChave();
  const sem = config.abrir(p, cifra); await sem.iniciar();
  assert.deepStrictEqual(sem.chave('amb'), { valor: 'amb', origem: 'ambiente' });
  assert.strictEqual(sem.chave('').origem, null);
});

// ---- rodada 1.1.0 ----
test('limpeza de áudios: itens Cancelado antigos também saem (sem texto, o item inteiro some)', () => {
  const h = historico.abrir(pasta());
  const mk = (estado, criadoEm) => { const i = h.criar({ criadoEm, estado }); const n = `${i.id}.webm`; fs.writeFileSync(h.caminhoAudio(n), 'x'); h.atualizar(i.id, { audio: n }); return i.id; };
  const velho = mk('cancelado', '2026-01-01T00:00:00Z'), novo = mk('cancelado', '2026-12-11T00:00:00Z'), pend = mk('pendente', '2026-01-01T00:00:00Z');
  assert.strictEqual(h.limparAudiosAntigos(30, Date.parse('2026-12-12T00:00:00Z')), 1);
  assert.strictEqual(h.obter(velho), null);
  assert.ok(!fs.existsSync(path.join(h.pastaAudio, `${velho}.webm`)));
  assert.ok(h.obter(novo).audio); assert.ok(h.obter(pend).audio);
});

test('recuperação não mexe em item Cancelado', () => {
  const p = pasta(); const h = historico.abrir(p);
  const i = h.criar({ estado: 'cancelado' }); const n = `${i.id}.webm`; fs.writeFileSync(h.caminhoAudio(n), 'x'); h.atualizar(i.id, { audio: n });
  const h2 = historico.abrir(p); h2.recuperar();
  assert.strictEqual(h2.obter(i.id).estado, 'cancelado');
});

test('configuração: atalho de colar o último texto e som de início', () => {
  const p = config.PADRAO;
  assert.strictEqual(p.atalhoUltimo, 'Alt+Shift+1'); assert.strictEqual(p.somInicio, true);
  assert.strictEqual(config.sanitizar({}).atalhoUltimo, 'Alt+Shift+1');
  assert.strictEqual(config.sanitizar({ atalhoUltimo: 'Ctrl+Alt+V' }).atalhoUltimo, 'Ctrl+Alt+V');
  assert.strictEqual(config.sanitizar({ atalhoUltimo: '' }).atalhoUltimo, '');                         // desligado
  assert.strictEqual(config.sanitizar({ atalhoUltimo: 'x; rm' }).atalhoUltimo, 'Alt+Shift+1');          // inválido volta ao padrão
  assert.strictEqual(config.sanitizar({ atalho: 'Alt+Shift+1' }).atalhoUltimo, '');                     // igual ao de gravar: desliga
  assert.strictEqual(config.sanitizar({ atalho: 'ALT+1', atalhoUltimo: 'alt+1' }).atalhoUltimo, '');
  assert.strictEqual(config.sanitizar({ somInicio: false }).somInicio, false);
  assert.strictEqual(config.sanitizar({ somInicio: 'x' }).somInicio, true);
});
