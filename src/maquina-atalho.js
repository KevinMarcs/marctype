// Regras do atalho: segurar e falar, dois toques para travar, Esc cancela.
// Não conhece teclado nem Electron: recebe eventos e chama ações. Fácil de testar.
const TOQUE_MAX_MS = 500; // apertar e soltar em menos que isso é um "toque"
const REPETICAO_MAX_MS = 1500; // repetição automática chega em menos que isso
const DUPLO_MAX_MS = 500; // tempo entre a soltura do 1º toque e o 2º aperto
const TRAVA_CANCELA_MS = 500; // novo toque até 500 ms depois de travar cancela; depois disso, envia

// acoes.iniciar() pode devolver false para recusar (ex.: ainda transcrevendo): a máquina fica ociosa.
function criarMaquina({ acoes, agendar = (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); }, agora = Date.now }) {
  // estados: ocioso | segurando | espera2 | travado
  let estado = 'ocioso';
  let abaixo = false;      // a combinação está pressionada agora
  let inicio = 0;
  let travadoEm = 0;
  let ultimoAperto = 0;
  let cancelaEspera = null;

  const limparEspera = () => { if (cancelaEspera) { cancelaEspera(); cancelaEspera = null; } };

  function aperto() {
    const t = agora();
    if (abaixo) {
      if (t - ultimoAperto < REPETICAO_MAX_MS) { ultimoAperto = t; return; } // repetição automática do teclado: ignora
      soltura();             // passou muito tempo sem repetição: a soltura se perdeu, trata como solta e aperta de novo
    }
    ultimoAperto = t;
    abaixo = true;
    if (estado === 'ocioso') {
      if (acoes.iniciar() === false) return; // recusado: continua ocioso; a soltura e a repetição serão ignoradas
      estado = 'segurando'; inicio = t;
    } else if (estado === 'espera2') {
      limparEspera();
      estado = 'travado'; travadoEm = t;
      acoes.travou();
    } else if (estado === 'travado') {
      estado = 'ocioso';
      if (t - travadoEm < TRAVA_CANCELA_MS) acoes.cancelar('travado-cedo', t - inicio);
      else acoes.enviar();
    }
  }

  function soltura() {
    if (!abaixo) return;
    abaixo = false;
    if (estado !== 'segurando') return;
    if (agora() - inicio >= TOQUE_MAX_MS) {
      estado = 'ocioso';
      acoes.enviar();
    } else {
      estado = 'espera2';
      cancelaEspera = agendar(() => {
        cancelaEspera = null;
        if (estado === 'espera2') { estado = 'ocioso'; acoes.cancelar('toque-curto', agora() - inicio); }
      }, DUPLO_MAX_MS);
    }
  }

  function esc() {
    if (estado === 'ocioso') return;
    limparEspera();
    estado = 'ocioso';
    acoes.cancelar('esc', agora() - inicio);
  }

  // O app encerrou a gravação por conta própria (limite de tempo, microfone que sumiu): volta ao repouso.
  function reiniciar() { limparEspera(); estado = 'ocioso'; }

  return { aperto, soltura, esc, reiniciar, estado: () => estado };
}

module.exports = { criarMaquina, TOQUE_MAX_MS, DUPLO_MAX_MS, TRAVA_CANCELA_MS };
