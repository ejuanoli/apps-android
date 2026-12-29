// Monta o site (espelho do app) a partir dos mesmos arquivos do app Android.
// Uso: node site/build-site.js [pasta-de-saída]     (padrão: site/dist; para o GitHub Pages use a pasta docs/ do repositório do site)
const fs = require('fs');
const path = require('path');

const assets = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const saida = path.resolve(process.argv[2] || path.join(__dirname, 'dist'));
fs.mkdirSync(saida, { recursive: true });

let html = fs.readFileSync(path.join(assets, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const marca = '<script src="nuvem.js"></script>';
if (!html.includes(marca)) throw new Error('index.html sem a tag do nuvem.js: rode site/pn.js antes.');
html = html.replace(marca, '<script src="web-shim.js"></script>\n' + marca);
html = html.replace('</head>', `<meta name="robots" content="noindex">
<link rel="icon" href="vb.png">
<style>body.web .mbox{max-width:520px;margin:0 auto}body.web .mbg{justify-content:center}</style>
</head>`);
fs.writeFileSync(path.join(saida, 'index.html'), html);
for (const f of ['nuvem.js', 'vb.png']) fs.copyFileSync(path.join(assets, f), path.join(saida, f));
fs.copyFileSync(path.join(__dirname, 'web-shim.js'), path.join(saida, 'web-shim.js'));
fs.writeFileSync(path.join(saida, '.nojekyll'), '');
console.log('Site gerado em ' + saida);
