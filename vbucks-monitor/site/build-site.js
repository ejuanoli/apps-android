// Monta o site (painel web de controle de contas) em UM arquivo HTML + nuvem.js + ícone: sem fontes nem bibliotecas externas.
// Uso: node site/build-site.js [pasta-de-saída]    (padrão: site/dist; para o GitHub Pages use a pasta docs/ do repositório do site)
const fs = require('fs');
const path = require('path');

const web = path.join(__dirname, 'web');
const nuvem = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'nuvem.js');
const saida = path.resolve(process.argv[2] || path.join(__dirname, 'dist'));
fs.mkdirSync(saida, { recursive: true });

const ler = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
let html = ler(path.join(web, 'index.html'));
// CSS e JS entram dentro do HTML: uma requisição a menos e nada bloqueando a primeira tela
html = html.replace('/*CSS*/', () => ler(path.join(web, 'app.css')).replace(/\n+/g, '\n').trim());
html = html.replace('/*JS*/', () => ler(path.join(web, 'app.js')).replace(/^\s*\/\/ .*$/gm, '').replace(/\n{2,}/g, '\n').trim());
fs.writeFileSync(path.join(saida, 'index.html'), html);
fs.copyFileSync(nuvem, path.join(saida, 'nuvem.js'));
fs.copyFileSync(path.join(web, 'vb.png'), path.join(saida, 'vb.png'));
fs.writeFileSync(path.join(saida, '.nojekyll'), '');
// remove arquivos do site anterior que não existem mais
for (const velho of ['web-shim.js']) { try { fs.unlinkSync(path.join(saida, velho)); } catch (e) { } }
const kb = (f) => (fs.statSync(path.join(saida, f)).size / 1024).toFixed(1) + ' KB';
console.log('Site gerado em ' + saida + '  (index.html ' + kb('index.html') + ', nuvem.js ' + kb('nuvem.js') + ', vb.png ' + kb('vb.png') + ')');
