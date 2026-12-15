// Colagem: guarda a área de transferência, coloca o texto, manda Ctrl+V, espera e devolve o que era do usuário.
// Sem Electron: recebe as peças (área, teclas, relógio), então dá para testar.

// Quanto esperar antes de devolver a área de transferência. Programas lentos para ler a área (Word, Outlook,
// WhatsApp) podem colar o que já foi devolvido se a espera for curta, então a espera longa vale para todos.
const ESPERA_MS = 1600;

// Falha detectável: o texto continua na área de transferência para o usuário colar à mão.
class ErroColagem extends Error {}

// area: { guardar(), escrever(texto), ler(), restaurar(guardado) }
// teclas(): manda Ctrl+V. modificadoresSoltos(): resolve true quando Alt/Shift/Ctrl/Win foram soltos.
// aoColar(): chamado logo depois do Ctrl+V, antes da espera da devolução.
async function colar({ texto, esperaMs = ESPERA_MS, area, teclas, modificadoresSoltos, dormir, aoColar }) {
  if (!(await modificadoresSoltos())) {
    try { await area.escrever(texto); } catch {}
    throw new ErroColagem('As teclas do atalho continuam apertadas.');
  }
  const guardado = await area.guardar();
  try { await area.escrever(texto); } catch { throw new ErroColagem('Não consegui usar a área de transferência.'); }
  try { teclas(); } catch { throw new ErroColagem('Não consegui enviar o Ctrl+V.'); }
  if (aoColar) aoColar();
  await dormir(esperaMs);
  // Se outro programa mexeu na área enquanto esperávamos, o que está lá agora é dele: não devolvemos por cima.
  if ((await area.ler()) !== texto) return { restaurou: false };
  await area.restaurar(guardado);
  return { restaurou: true };
}

module.exports = { colar, ErroColagem, ESPERA_MS };
