// Prova técnica: Alt+1 (segurar/soltar), neutralização do menu e colagem numa janela de teste própria.
const { app, clipboard } = require('electron');
const path = require('path'); const fs = require('fs'); const os = require('os');
const { spawn } = require('child_process');
const BASE_TMP = path.join(__dirname, '..', '.cache', 'tmp'); fs.mkdirSync(BASE_TMP, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(BASE_TMP, 'marctype-prova-')));
const neutro = process.env.PROVA_NEUTRO !== '0';
const dir = fs.mkdtempSync(path.join(BASE_TMP, 'marctype-prova-io-'));
const saida = path.join(dir, 'saida.json'); const focoArq = path.join(dir, 'foco.txt');
const eventos = [];
app.whenReady().then(async () => {
  const tec = require('../src/teclado');
  await clipboard.writeText('ORIGINAL-DA-AREA');
  const t0 = Date.now(); const reg = (x) => eventos.push(`${Date.now() - t0}ms ${x}`);
  tec.registrar('Alt+1', {
    iniciar: () => reg('iniciar'), travou: () => reg('travou'), cancelar: (m) => reg('cancelar ' + m),
    enviar: async () => {
      reg('enviar');
      const emFoco = fs.existsSync(focoArq) && fs.readFileSync(focoArq, 'utf8') === '1';
      if (!emFoco) { reg('NAO colou: janela de teste sem foco'); return; }
      await tec.colar('Olá, isto é um teste de colagem.'); reg('colou');
    },
  }, { neutralizar: neutro });
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'janela-teste.ps1'),
    '-Saida', saida, '-FocoArq', focoArq, ...(process.env.PROVA_ALT_ANTES === '1' ? ['-AltAntes'] : [])], { stdio: 'inherit' });
  ps.on('exit', async () => {
    const r = fs.existsSync(saida) ? JSON.parse(fs.readFileSync(saida, 'utf8').replace(/^\uFEFF/, '')) : { erro: 'sem saida' };
    console.log(JSON.stringify({ neutralizacao: neutro, altAntes: process.env.PROVA_ALT_ANTES === '1', ...r, areaDepois: await clipboard.readText(), eventos }, null, 1));
    tec.parar(); app.quit();
  });
});
