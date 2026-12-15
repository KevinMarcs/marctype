// Ponte entre as telas e o processo principal. Só passa o que está listado aqui.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('marctype', {
  // janela principal
  config: () => ipcRenderer.invoke('config:obter'),
  salvarConfig: (c) => ipcRenderer.invoke('config:salvar', c),
  salvarChave: (k) => ipcRenderer.invoke('chave:salvar', k),
  apagarChave: () => ipcRenderer.invoke('chave:apagar'),
  listar: (busca) => ipcRenderer.invoke('hist:listar', busca),
  copiar: (id) => ipcRenderer.invoke('hist:copiar', id),
  audio: (id) => ipcRenderer.invoke('hist:audio', id),
  retranscrever: (id) => ipcRenderer.invoke('hist:retranscrever', id),
  apagar: (id) => ipcRenderer.invoke('hist:apagar', id),
  tentarTodos: () => ipcRenderer.invoke('hist:tentarTodos'),
  pausarAtalho: () => ipcRenderer.invoke('atalho:pausar'),
  retomarAtalho: () => ipcRenderer.invoke('atalho:retomar'),
  aoMudarHistorico: (f) => ipcRenderer.on('hist:mudou', () => f()),
  // barrinha (gravador)
  aoIniciar: (f) => ipcRenderer.on('rec:iniciar', (_, d) => f(d)),
  aoParar: (f) => ipcRenderer.on('rec:parar', () => f()),
  aoCancelar: (f) => ipcRenderer.on('rec:cancelar', () => f()),
  aoMudarEstado: (f) => ipcRenderer.on('barra:estado', (_, d) => f(d)),
  enviarPedaco: (id, dados) => ipcRenderer.send('rec:chunk', id, dados),
  fim: (id, ms) => ipcRenderer.send('rec:fim', id, ms),
  erroGravacao: (id, msg) => ipcRenderer.send('rec:erro', id, msg),
  avisoGravacao: (id, tipo) => ipcRenderer.send('rec:aviso', id, tipo),
  acaoBarra: (nome) => ipcRenderer.send('barra:acao', nome),
  // aulas: janela principal
  aulasEstado: () => ipcRenderer.invoke('aulas:estado'),
  aulasListar: () => ipcRenderer.invoke('aulas:listar'),
  aulasIniciar: (titulo, idioma) => ipcRenderer.invoke('aulas:iniciar', titulo, idioma),
  aulasParar: () => ipcRenderer.invoke('aulas:parar'),
  aulasTranscrever: (id) => ipcRenderer.invoke('aulas:transcrever', id),
  aulasApagar: (id) => ipcRenderer.invoke('aulas:apagar', id),
  aulasAbrirNota: (id) => ipcRenderer.invoke('aulas:abrirNota', id),
  aulasEscolherPasta: () => ipcRenderer.invoke('aulas:escolherPasta'),
  aoMudarAulas: (f) => ipcRenderer.on('aulas:mudou', () => f()),
  aoNivelAula: (f) => ipcRenderer.on('aulas:nivel', (_, d) => f(d)),
  // aulas: janela gravadora (oculta)
  aulaPedaco: (id, parte, seq, dados) => ipcRenderer.send('aula:pedaco', id, parte, seq, dados),
  aulaNivel: (id, parte, nivel, som) => ipcRenderer.send('aula:nivel', id, parte, nivel, som),
  aulaSaida: (id, parte, motivo) => ipcRenderer.send('aula:saida', id, parte, motivo),
});
