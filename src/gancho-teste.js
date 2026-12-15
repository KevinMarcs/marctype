// Ganchos só para teste. Este arquivo NÃO vai no instalador (fica de fora do pacote final, veja package.json).
// Sem ele, o app roda normal e nada aqui existe. Cada gancho só age se a variável de ambiente estiver definida.
const fs = require('fs');
const env = process.env;
const lerFlag = (arq) => !!arq && fs.existsSync(arq);

module.exports = {
  userData: env.MARCTYPE_USERDATA,                            // pasta de dados separada da do usuário
  autoteste: env.MARCTYPE_AUTOTESTE,                          // pasta de comandos (src/autoteste.js)
  tema: env.MARCTYPE_TESTE_TEMA,                              // 'light' | 'dark'
  semQuente: env.MARCTYPE_TESTE_SEM_QUENTE === '1',           // fecha o microfone logo depois de gravar
  semNeutralizar: env.MARCTYPE_TESTE_SEM_NEUTRALIZAR === '1',
  limiteMs: Number(env.MARCTYPE_TESTE_LIMITE_MS) || 0,        // limite de gravação encurtado
  avisoAntesMs: Number(env.MARCTYPE_TESTE_AVISO_ANTES_MS) || 0,
  aulaSilencioMs: Number(env.MARCTYPE_TESTE_AULA_SILENCIO_MS) || 0,   // silêncio que encerra a aula, encurtado
  aulaTetoMs: Number(env.MARCTYPE_TESTE_AULA_TETO_MS) || 0,           // teto de 5 h, encurtado
  pastaDialogo: env.MARCTYPE_TESTE_PASTA_DIALOGO,                     // no lugar do diálogo de escolher a pasta das notas
  atrasoRedeMs: Number(env.MARCTYPE_TESTE_ATRASO_REDE_MS) || 0,
  semRede: () => lerFlag(env.MARCTYPE_TESTE_SEM_REDE),        // enquanto o arquivo existir, a rede "cai"
  falhaColagem: () => lerFlag(env.MARCTYPE_TESTE_FALHA_COLAGEM),
  // Janela de teste fora de foco: arquivo com '0'. Não cola e não gasta chamada à API.
  semFoco: () => !!env.MARCTYPE_TESTE_FOCO && !(fs.existsSync(env.MARCTYPE_TESTE_FOCO) && fs.readFileSync(env.MARCTYPE_TESTE_FOCO, 'utf8') === '1'),
  log: (m) => { if (env.MARCTYPE_TESTE_LOG) fs.appendFileSync(env.MARCTYPE_TESTE_LOG, `${Date.now()} ${m}\n`); },
  contarChamada: () => { if (env.MARCTYPE_TESTE_CONTAGEM) fs.appendFileSync(env.MARCTYPE_TESTE_CONTAGEM, `${Date.now()}\n`); },
};
