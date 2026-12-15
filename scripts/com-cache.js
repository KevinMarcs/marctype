// Roda um comando com os caches do Electron dentro da pasta do projeto.
// Uso: node scripts/com-cache.js npm install
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const raiz = path.resolve(__dirname, '..');
const tmp = path.join(raiz, '.cache', 'tmp'); fs.mkdirSync(tmp, { recursive: true });
process.env.electron_config_cache = path.join(raiz, '.cache', 'electron');
process.env.ELECTRON_BUILDER_CACHE = path.join(raiz, '.cache', 'electron-builder');
process.env.npm_config_cache = path.join(raiz, '.cache', 'npm');
process.env.TEMP = tmp; process.env.TMP = tmp;   // nada de arquivo temporário fora da pasta do projeto
process.env.PATH = path.join(raiz, 'node_modules', '.bin') + path.delimiter + process.env.PATH;
const r = spawnSync(process.argv.slice(2).join(' '), { stdio: 'inherit', shell: true, cwd: raiz });
process.exit(r.status === null ? 1 : r.status);
