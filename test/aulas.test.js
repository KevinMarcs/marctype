const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const au = require('../src/aulas');
const config = require('../src/config');
const BASE_TMP = path.join(__dirname, '..', '.cache', 'tmp'); fs.mkdirSync(BASE_TMP, { recursive: true });
const pasta = () => fs.mkdtempSync(path.join(BASE_TMP, 'aulas-teste-'));

// ---------- tempo e nomes ----------
test('marca de tempo: [mm:ss] e [h:mm:ss]', () => {
  assert.strictEqual(au.formatarMarca(0), '[00:00]');
  assert.strictEqual(au.formatarMarca(65.9), '[01:05]');
  assert.strictEqual(au.formatarMarca(3599), '[59:59]');
  assert.strictEqual(au.formatarMarca(3600), '[1:00:00]');
  assert.strictEqual(au.formatarMarca(5 * 3600 + 7 * 60 + 9), '[5:07:09]');
  assert.strictEqual(au.formatarDuracao(-4), '00:00');
});

test('título padrão é AAAA-MM-DD HHhMM', () => {
  assert.strictEqual(au.tituloPadrao(new Date(2026, 11, 4, 9, 5)), '2026-12-04 09h05');
});

test('limpa caracteres inválidos do Windows e do Obsidian', () => {
  assert.strictEqual(au.limparNomeArquivo('Aula 1: Intro #2 [parte] ^x | a/b\\c?*"<>'), 'Aula 1 Intro 2 parte x a b c');
  assert.strictEqual(au.limparNomeArquivo('  ..fim...  '), 'fim');
  assert.strictEqual(au.limparNomeArquivo('linha\nquebrada\ttab\u0000nulo'), 'linha quebrada tab nulo');
  assert.strictEqual(au.limparNomeArquivo('CON'), 'CON_');
  assert.strictEqual(au.limparNomeArquivo('com1.txt'), 'com1.txt_');
  assert.strictEqual(au.limparNomeArquivo('Introdução à lógica'), 'Introdução à lógica');
  assert.strictEqual(au.limparNomeArquivo('a\u202eb\u200bc'), 'abc');
  assert.strictEqual(au.limparNomeArquivo('x'.repeat(300)).length, 100);
});

test('títulos: vazio ou só inválidos cai na data; H1 mantém o que foi digitado', () => {
  const d = new Date(2026, 0, 2, 15, 30);
  assert.deepStrictEqual(au.titulos('', d), { nome: '2026-01-02 15h30', h1: '2026-01-02 15h30' });
  assert.deepStrictEqual(au.titulos('  ///:::  ', d), { nome: '2026-01-02 15h30', h1: '2026-01-02 15h30' });
  const t = au.titulos('Aula 1: Intro #2', d);
  assert.strictEqual(t.nome, 'Aula 1 Intro 2'); assert.strictEqual(t.h1, 'Aula 1: Intro #2');
  assert.strictEqual(au.titulos('a\nb', d).h1, 'a b');
});

test('título longo é cortado para caber no limite de caminho do Windows', () => {
  const longa = 'C:\\' + 'p'.repeat(200);
  const t = au.titulos('y'.repeat(100), new Date(), longa);
  assert.ok(longa.length + '\\Aula - '.length + t.nome.length + ' (99).md'.length <= 260);
});

// ---------- linha do tempo ----------
test('partes: deslocamento pelo início da parte e nunca antes do fim da anterior', () => {
  const partes = [
    { inicioMs: 0, duracaoSeg: 100.4, texto: [{ inicio: 0, texto: 'a' }, { inicio: 50, texto: 'b' }] },
    { inicioMs: 130000, duracaoSeg: 60, texto: [{ inicio: 5, texto: 'c' }] },
    { inicioMs: 150000, duracaoMs: 30000, texto: [{ inicio: 1, texto: 'd' }] },   // começa "antes" do fim da anterior (190): empurra
  ];
  const { deslocamentos, totalSeg } = au.linhaDoTempo(partes);
  assert.deepStrictEqual(deslocamentos, [0, 130, 190]);
  assert.strictEqual(totalSeg, 220);
  const j = au.juntarParagrafos(partes);
  assert.deepStrictEqual(j.paragrafos.map((p) => [p.inicio, p.texto]), [[0, 'a'], [50, 'b'], [135, 'c'], [191, 'd']]);
});

test('partes sem início (recuperadas) seguem em sequência pela duração', () => {
  const partes = [{ inicioMs: null, duracaoSeg: 10, texto: [{ inicio: 1, texto: 'x' }] }, { inicioMs: null, duracaoSeg: 5, texto: [{ inicio: 2, texto: 'y' }] }];
  assert.deepStrictEqual(au.linhaDoTempo(partes).deslocamentos, [0, 10]);
  assert.deepStrictEqual(au.juntarParagrafos(partes).paragrafos.map((p) => p.inicio), [1, 12]);
});

// ---------- nota ----------
test('nota: frontmatter, H1, aviso e parágrafos com marca', () => {
  const nota = au.montarNota({ titulo: 'Minha aula', data: new Date(2026, 11, 14, 10, 0), totalSeg: 3725, paragrafos: [{ inicio: 0, texto: 'Olá.' }, { inicio: 3661, texto: 'Fim\ncom quebra.' }] });
  assert.strictEqual(nota, '---\ntags: [aula, transcricao]\ndata: 2026-12-14\nduracao: "1:02:05"\n---\n\n# Minha aula\n\n> Transcrição automática. Pode ter erros em siglas e nomes.\n\n[00:00] Olá.\n\n[1:01:01] Fim com quebra.\n');
});

test('título com aspas, dois-pontos e # não quebra o YAML (fica só no H1)', () => {
  const nota = au.montarNota({ titulo: 'a: "b" #c\n- d', data: new Date(2026, 0, 1), totalSeg: 5, paragrafos: [{ inicio: 0, texto: 'x' }] });
  const fm = nota.split('---')[1];
  assert.ok(!/a: "b"/.test(fm));
  assert.deepStrictEqual(fm.trim().split('\n'), ['tags: [aula, transcricao]', 'data: 2026-01-01', 'duracao: "00:05"']);
});

test('nota nova nunca sobrescreve: acrescenta (2), (3)', () => {
  const p = pasta();
  const a = au.gravarNotaNova(p, 'Aula X', 'um');
  const b = au.gravarNotaNova(p, 'Aula X', 'dois');
  const c = au.gravarNotaNova(p, 'Aula X', 'tres');
  assert.deepStrictEqual([a, b, c].map((x) => path.basename(x)), ['Aula - Aula X.md', 'Aula - Aula X (2).md', 'Aula - Aula X (3).md']);
  assert.strictEqual(fs.readFileSync(a, 'utf8'), 'um'); assert.strictEqual(fs.readFileSync(c, 'utf8'), 'tres');
  assert.deepStrictEqual(fs.readdirSync(p).filter((f) => f.endsWith('.tmp')), []);
});

test('pasta inexistente: erro claro e a árvore não é criada', () => {
  const p = path.join(pasta(), 'nao', 'existe');
  assert.throws(() => au.gravarNotaNova(p, 'X', 'a'), (e) => e instanceof au.ErroNota && /não existe/.test(e.message));
  assert.ok(!fs.existsSync(path.join(p, '..')));
});

// ---------- registro, partes e recuperação ----------
test('partes: abre, fecha como .webm, e parte vazia some do registro', () => {
  const dados = pasta(); const s = au.abrir(dados);
  const a = s.criar({ titulo: 'T' });
  assert.strictEqual(s.abrirParte(a.id, 0), 1);
  fs.appendFileSync(s.caminhoParteAberta(a.id, 1), Buffer.from('abc')); fs.appendFileSync(s.caminhoParteAberta(a.id, 1), Buffer.from('def'));
  assert.ok(s.fecharParte(a.id, 1, { duracaoMs: 1234.6, som: true }));
  assert.strictEqual(fs.readFileSync(s.caminhoAudio(`${a.id}-1.webm`), 'utf8'), 'abcdef');   // pedaços em ordem, num arquivo só
  assert.strictEqual(s.abrirParte(a.id, 5000), 2);
  assert.ok(!s.fecharParte(a.id, 2, {}));
  const i = s.obter(a.id);
  assert.strictEqual(i.partes.length, 1); assert.strictEqual(i.partes[0].duracaoMs, 1235); assert.strictEqual(i.partes[0].aberta, false);
  assert.strictEqual(s.abrirParte(a.id, 6000), 2);   // número da próxima parte não repete
});

test('recuperação: aula gravando vira Pendente, com o áudio fechado; vazia some', () => {
  const dados = pasta(); const s = au.abrir(dados);
  const a = s.criar({ titulo: 'Com áudio' }); s.abrirParte(a.id, 0); fs.writeFileSync(s.caminhoParteAberta(a.id, 1), 'audio');
  const b = s.criar({ titulo: 'Vazia' }); s.abrirParte(b.id, 0);
  const c = s.criar({ titulo: 'Transcrevendo', estado: 'transcrevendo' }); s.abrirParte(c.id, 0); fs.writeFileSync(s.caminhoParteAberta(c.id, 1), 'x'); s.fecharParte(c.id, 1, { som: true });
  const r = au.abrir(dados);   // reabre o app
  assert.strictEqual(r.recuperar(), 3);
  assert.strictEqual(r.obter(a.id).estado, 'pendente'); assert.match(r.obter(a.id).erro, /fechado/);
  assert.ok(fs.existsSync(r.caminhoAudio(`${a.id}-1.webm`))); assert.ok(!fs.existsSync(r.caminhoParteAberta(a.id, 1)));
  assert.strictEqual(r.obter(b.id), null);
  assert.strictEqual(r.obter(c.id).estado, 'pendente');
  assert.strictEqual(r.recuperar(), 0);
});

test('recuperação: .part sem registro vira aula pendente; vários na mesma aula ficam em ordem', () => {
  const dados = pasta(); au.abrir(dados);
  const arq = path.join(dados, 'aulas');
  fs.writeFileSync(path.join(arq, 'abc-2.part'), 'b'); fs.writeFileSync(path.join(arq, 'abc-1.part'), 'a'); fs.writeFileSync(path.join(arq, 'vazio-1.part'), '');
  const s = au.abrir(dados); assert.ok(s.recuperar() >= 2);
  const i = s.obter('abc');
  assert.strictEqual(i.estado, 'pendente'); assert.deepStrictEqual(i.partes.map((p) => p.n), [1, 2]);
  assert.strictEqual(s.obter('vazio'), null);
  assert.ok(fs.existsSync(path.join(arq, 'abc-1.webm')) && fs.existsSync(path.join(arq, 'abc-2.webm')));
});

test('retenção: só apaga áudio de aula pronta e velha; pendente nunca perde áudio', () => {
  const dados = pasta(); const s = au.abrir(dados);
  const mk = (estado, dias) => {
    const i = s.criar({ estado, criadoEm: new Date(Date.now() - dias * 86400000).toISOString() });
    s.abrirParte(i.id, 0); fs.writeFileSync(s.caminhoParteAberta(i.id, 1), 'x'); s.fecharParte(i.id, 1, { som: true }); return i.id;
  };
  const velhaPronta = mk('pronta', 40), novaPronta = mk('pronta', 5), velhaPendente = mk('pendente', 400), velhaTranscrevendo = mk('transcrevendo', 400);
  assert.strictEqual(s.limparAudiosAntigos(30), 1);
  assert.ok(!fs.existsSync(s.caminhoAudio(`${velhaPronta}-1.webm`)));
  for (const id of [novaPronta, velhaPendente, velhaTranscrevendo]) assert.ok(fs.existsSync(s.caminhoAudio(`${id}-1.webm`)));
  assert.strictEqual(s.obter(velhaPronta).estado, 'pronta');   // o registro fica
  assert.strictEqual(s.limparAudiosAntigos(0), 0);
});

test('apagar remove áudio e registro, mas nunca a nota', () => {
  const dados = pasta(); const notas = pasta(); const s = au.abrir(dados);
  const nota = au.gravarNotaNova(notas, 'Nota', 'texto');
  const i = s.criar({ estado: 'pronta', nota }); s.abrirParte(i.id, 0); fs.writeFileSync(s.caminhoParteAberta(i.id, 1), 'x'); s.fecharParte(i.id, 1, { som: true });
  assert.ok(s.remover(i.id));
  assert.strictEqual(s.obter(i.id), null); assert.ok(!fs.existsSync(s.caminhoAudio(`${i.id}-1.webm`)));
  assert.strictEqual(fs.readFileSync(nota, 'utf8'), 'texto');
});

test('config: pasta e idioma da aula têm padrão e validação', () => {
  const c = config.sanitizar({});
  assert.strictEqual(c.pastaAulas, require('path').join(require('os').homedir(), 'Documents')); assert.strictEqual(c.idiomaAula, 'pt-BR');
  assert.strictEqual(config.sanitizar({ idiomaAula: 'xx', pastaAulas: '   ' }).idiomaAula, 'pt-BR');
  assert.strictEqual(config.sanitizar({ idiomaAula: 'es', pastaAulas: 'D:\\n' }).pastaAulas, 'D:\\n');
});
