const test = require('node:test');
const assert = require('node:assert');
const { criarMaquina } = require('../src/maquina-atalho');

// Relógio falso: agendar guarda a função e o tempo; avancar() dispara o que venceu.
function montar() {
  let t = 1000; const fila = []; const log = [];
  const acoes = {
    iniciar: () => log.push('iniciar'), travou: () => log.push('travou'),
    enviar: () => log.push('enviar'), cancelar: (m) => log.push('cancelar:' + m),
  };
  const agendar = (f, ms) => { const item = { f, em: t + ms, vivo: true }; fila.push(item); return () => { item.vivo = false; }; };
  const m = criarMaquina({ acoes, agendar, agora: () => t });
  const avancar = (ms) => { t += ms; for (const i of fila) if (i.vivo && i.em <= t) { i.vivo = false; i.f(); } };
  return { m, log, avancar };
}

test('segurar e soltar: inicia e envia', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(1200); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'enviar']);
  assert.strictEqual(m.estado(), 'ocioso');
});

test('repetição automática do teclado é ignorada', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(50); m.aperto(); avancar(50); m.aperto(); avancar(800); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'enviar']);
});

test('dois toques rápidos travam; um terceiro toque envia', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(100); m.soltura();
  avancar(200); m.aperto(); avancar(100); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'travou']);
  assert.strictEqual(m.estado(), 'travado');
  avancar(5000);
  m.aperto(); avancar(100); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'travou', 'enviar']);
  assert.strictEqual(m.estado(), 'ocioso');
});

test('um toque só, sem segundo em 500 ms, descarta', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(100); m.soltura();
  avancar(499); assert.deepStrictEqual(log, ['iniciar']);
  avancar(2); assert.deepStrictEqual(log, ['iniciar', 'cancelar:toque-curto']);
  assert.strictEqual(m.estado(), 'ocioso');
});

test('segundo toque depois de 500 ms começa uma gravação nova', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(100); m.soltura(); avancar(600);
  m.aperto(); avancar(1000); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'cancelar:toque-curto', 'iniciar', 'enviar']);
});

test('Esc cancela segurando, na espera e travado; sem gravação não faz nada', () => {
  let x = montar(); x.m.esc(); assert.deepStrictEqual(x.log, []);
  x = montar(); x.m.aperto(); x.avancar(1000); x.m.esc(); x.m.soltura();
  assert.deepStrictEqual(x.log, ['iniciar', 'cancelar:esc']);
  x = montar(); x.m.aperto(); x.avancar(50); x.m.soltura(); x.m.esc(); x.avancar(1000);
  assert.deepStrictEqual(x.log, ['iniciar', 'cancelar:esc']);
  x = montar(); x.m.aperto(); x.avancar(50); x.m.soltura(); x.avancar(100); x.m.aperto(); x.m.soltura(); x.m.esc();
  assert.deepStrictEqual(x.log, ['iniciar', 'travou', 'cancelar:esc']);
});

test('depois do Esc segurado, soltar não envia', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(800); m.esc(); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'cancelar:esc']);
});

test('soltura perdida: um novo aperto depois de muito tempo não deixa a gravação presa', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(5000);          // nenhuma repetição e nenhuma soltura chegaram
  m.aperto();                         // trata como soltura (envia) e novo aperto (inicia outra)
  assert.deepStrictEqual(log, ['iniciar', 'enviar', 'iniciar']);
});

// ---- regras da rodada 1.1.0 ----
test('toque de 400 ms ainda é toque: sem segundo toque, cancela e não envia', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(400); m.soltura();
  avancar(501);
  assert.deepStrictEqual(log, ['iniciar', 'cancelar:toque-curto']);
});

test('segurar 500 ms ou mais já é "segurar e falar": envia ao soltar', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(500); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'enviar']);
});

test('novo toque até 500 ms depois de travar cancela; a soltura do próprio toque que travou não conta', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(100); m.soltura(); avancar(200);
  m.aperto(); avancar(120); m.soltura();             // travou
  avancar(300); m.aperto(); avancar(80); m.soltura(); // 420 ms depois de travar
  assert.deepStrictEqual(log, ['iniciar', 'travou', 'cancelar:travado-cedo']);
  assert.strictEqual(m.estado(), 'ocioso');
});

test('novo toque 500 ms ou mais depois de travar encerra e envia', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(100); m.soltura(); avancar(200);
  m.aperto(); m.soltura();
  avancar(500); m.aperto(); m.soltura();
  assert.deepStrictEqual(log, ['iniciar', 'travou', 'enviar']);
});

test('início recusado: fica ocioso, não trava, não envia e ignora a soltura', () => {
  let recusa = true; const log = [];
  let t = 1000;
  const m = criarMaquina({ agora: () => t, agendar: () => () => {},
    acoes: { iniciar: () => { log.push('iniciar'); return recusa ? false : undefined; }, travou: () => log.push('travou'), enviar: () => log.push('enviar'), cancelar: (x) => log.push('cancelar:' + x) } });
  m.aperto(); t += 800; m.soltura();
  assert.deepStrictEqual(log, ['iniciar']);
  assert.strictEqual(m.estado(), 'ocioso');
  // dois toques com a gravação recusada também não travam nada
  t += 100; m.aperto(); t += 50; m.soltura(); t += 100; m.aperto(); t += 50; m.soltura();
  assert.ok(!log.includes('travou') && !log.includes('enviar'));
  // liberado: volta a gravar normalmente
  recusa = false; t += 2000; m.aperto(); t += 900; m.soltura();
  assert.deepStrictEqual(log.slice(-2), ['iniciar', 'enviar']);
});

test('reiniciar: o app encerrou a gravação sozinho; soltar a tecla depois não envia de novo', () => {
  const { m, log, avancar } = montar();
  m.aperto(); avancar(2000);
  m.reiniciar();
  m.soltura();
  assert.deepStrictEqual(log, ['iniciar']);
  assert.strictEqual(m.estado(), 'ocioso');
});
