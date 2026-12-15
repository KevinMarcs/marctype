// Gera o PACOTE DE TESTE: o mesmo app, mas com os ganchos de teste (src/gancho-teste.js e src/autoteste.js) dentro.
// Sai em .cache/pacote-teste, longe de dist. Nunca vira instalador. Uso: npm run dist:teste
const fs = require('fs');
const path = require('path');
const raiz = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8'));
const config = { ...pkg.build };
config.directories = { output: path.join('.cache', 'pacote-teste') };
config.files = pkg.build.files.filter((f) => !/^!src\/(autoteste|gancho-teste)\.js$/.test(f));
const arq = path.join(raiz, '.cache', 'builder-teste.json');
fs.mkdirSync(path.dirname(arq), { recursive: true });
fs.writeFileSync(arq, JSON.stringify(config, null, 2));
const { spawnSync } = require('child_process');
const r = spawnSync(process.execPath, [path.join(__dirname, 'com-cache.js'), 'electron-builder', '--win', '--dir', '--config', `"${arq}"`], { stdio: 'inherit', cwd: raiz });
process.exit(r.status === null ? 1 : r.status);
