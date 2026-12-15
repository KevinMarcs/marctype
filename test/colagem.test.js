const test = require('node:test');
const assert = require('node:assert');
const { colar, ErroColagem, ESPERA_MS } = require('../src/colagem');

// Área de transferência e teclado falsos, com relógio falso.
function montar({ areaInicial = 'DO-USUARIO', soltos = true, falhaTeclas = false, falhaEscrita = false } = {}) {
  const eventos = []; let conteudo = areaInicial; let t = 0;
  const area = {
    guardar: async () => { eventos.push('guardar'); return conteudo; },
    escrever: async (x) => { if (falhaEscrita) throw new Error('x'); eventos.push('escrever'); conteudo = x; },
    ler: async () => conteudo,
    restaurar: async (g) => { eventos.push('restaurar'); conteudo = g; },
  };
  const dormir = async (ms) => { eventos.push('espera:' + ms); t += ms; };
  const teclas = () => { if (falhaTeclas) throw new Error('sem teclas'); eventos.push('ctrl+v'); };
  return { eventos, area, teclas, dormir, modificadoresSoltos: async () => soltos, ler: () => conteudo, mudar: (v) => { conteudo = v; }, agora: () => t };
}

test('colar: guarda, escreve, Ctrl+V, espera e devolve a área do usuário', async () => {
  const m = montar();
  const r = await colar({ texto: 'Olá', esperaMs: 700, ...m });
  assert.deepStrictEqual(m.eventos, ['guardar', 'escrever', 'ctrl+v', 'espera:700', 'restaurar']);
  assert.strictEqual(m.ler(), 'DO-USUARIO');
  assert.deepStrictEqual(r, { restaurou: true });
});

test('colar: outro programa mexeu na área durante a espera, então não devolve por cima', async () => {
  const m = montar();
  const dormirOriginal = m.dormir;
  m.dormir = async (ms) => { await dormirOriginal(ms); m.mudar('COPIADO-NO-MEIO'); };
  const r = await colar({ texto: 'Olá', esperaMs: 700, ...m });
  assert.deepStrictEqual(r, { restaurou: false });
  assert.ok(!m.eventos.includes('restaurar'));
  assert.strictEqual(m.ler(), 'COPIADO-NO-MEIO');
});

test('colar: aoColar roda depois do Ctrl+V e antes da espera', async () => {
  const m = montar(); const ordem = [];
  await colar({ texto: 'x', ...m, aoColar: () => ordem.push(m.eventos.join('>')) });
  assert.strictEqual(ordem[0], 'guardar>escrever>ctrl+v');
});

test('colar: falha ao mandar Ctrl+V deixa o texto na área e avisa', async () => {
  const m = montar({ falhaTeclas: true });
  await assert.rejects(colar({ texto: 'Olá', ...m }), (e) => e instanceof ErroColagem);
  assert.strictEqual(m.ler(), 'Olá');
  assert.ok(!m.eventos.includes('restaurar') && !m.eventos.some((e) => e.startsWith('espera')));
});

test('colar: tecla do atalho ainda apertada não cola, mas deixa o texto na área', async () => {
  const m = montar({ soltos: false });
  await assert.rejects(colar({ texto: 'Olá', ...m }), (e) => e instanceof ErroColagem && /apertadas/.test(e.message));
  assert.strictEqual(m.ler(), 'Olá');
  assert.ok(!m.eventos.includes('ctrl+v'));
});

test('colar: sem acesso à área de transferência avisa', async () => {
  const m = montar({ falhaEscrita: true });
  await assert.rejects(colar({ texto: 'Olá', ...m }), (e) => e instanceof ErroColagem);
});

test('espera: a mesma para todos os programas, longa o bastante para os lentos', () => {
  assert.ok(ESPERA_MS >= 1500);
});
