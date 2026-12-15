// SÓ NO PACOTE DE TESTE (fora do instalador). Ativado por MARCTYPE_AUTOTESTE=<pasta>: lê comandos cmd-N.json da pasta e grava res-N.json.
const fs = require('fs');
const path = require('path');
const { screen, nativeTheme, globalShortcut } = require('electron');

function ligar(pasta, { janela, barra, gravador }) {
  const alvo = { principal: janela, barra, gravador };
  let ocupado = false;
  setInterval(async () => {
    if (ocupado) return;
    const arq = fs.readdirSync(pasta).find((f) => /^cmd-\d+\.json$/.test(f));
    if (!arq) return;
    ocupado = true;
    const n = arq.match(/\d+/)[0]; let r;
    try {
      const c = JSON.parse(fs.readFileSync(path.join(pasta, arq), 'utf8')); fs.unlinkSync(path.join(pasta, arq));
      const w = c.janela ? alvo[c.janela]() : null;
      if (c.op === 'js') r = { ok: true, valor: await w.webContents.executeJavaScript(c.codigo, !!c.gesto) };
      else if (c.op === 'captura') { const img = await w.webContents.capturePage(); fs.writeFileSync(c.arquivo, img.toPNG()); r = { ok: true, tamanho: img.getSize() }; }
      else if (c.op === 'tamanho') { if (c.conteudo) w.setContentSize(c.largura, c.altura); else w.setSize(c.largura, c.altura); r = { ok: true, conteudo: w.getContentSize() }; }
      else if (c.op === 'sair') { r = { ok: true }; setTimeout(() => require('electron').app.quit(), 50); }   // igual a "Sair" na bandeja
      else if (c.op === 'fechar') { w.close(); r = { ok: true }; }   // igual ao botão X da janela
      else if (c.op === 'visivel') r = { ok: true, valor: w.isVisible() };
      else if (c.op === 'focada') r = { ok: true, valor: w.isFocused() };
      else if (c.op === 'tema') { nativeTheme.themeSource = c.valor; r = { ok: true }; }
      else if (c.op === 'registrado') r = { ok: true, valor: globalShortcut.isRegistered(c.acelerador) };
      else if (c.op === 'tecla') {   // teclas entregues direto à página (não passam pelo Windows nem pelo programa em foco)
        const mods = c.modificadores || [];
        w.webContents.sendInputEvent({ type: 'keyDown', keyCode: c.tecla, modifiers: mods });
        w.webContents.sendInputEvent({ type: 'keyUp', keyCode: c.tecla, modifiers: mods });
        r = { ok: true };
      } else if (c.op === 'botao') {   // centro de um elemento em coordenadas de tela (pixels físicos), para o clique de teste
        const rect = await w.webContents.executeJavaScript(`(() => { const e = document.querySelector(${JSON.stringify(c.seletor)}); if (!e || e.hidden) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()`);
        if (!rect) r = { ok: false, erro: 'elemento invisível' };
        else {
          const b = w.getBounds();
          const p = screen.dipToScreenPoint({ x: Math.round(b.x + rect[0] + rect[2] / 2), y: Math.round(b.y + rect[1] + rect[3] / 2) });
          r = { ok: true, x: p.x, y: p.y, pid: process.pid, visivel: w.isVisible() };
        }
      } else r = { ok: false, erro: 'op desconhecida' };
    } catch (e) { r = { ok: false, erro: String(e.message || e) }; }
    fs.writeFileSync(path.join(pasta, `res-${n}.json`), JSON.stringify(r));
    ocupado = false;
  }, 100);
}
module.exports = { ligar };
