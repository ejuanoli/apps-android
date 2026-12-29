// Servidor de teste: finge ser o Supabase (usa o MESMO vbm_auth.sql, num Postgres em memória) e serve o site gerado por
// site/build-site.js. Serve para testar o site e o app sem mexer no banco de verdade.
// Uso: npm i && node servidor-teste.mjs <pasta-do-site> [porta]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { criarBanco } from './banco-teste.mjs';

const pasta = path.resolve(process.argv[2] || '../site/dist');
const porta = Number(process.argv[3] || 5190);
const { rpc } = await criarBanco();
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const m = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m) {
    let dados = '';
    req.on('data', (c) => (dados += c));
    req.on('end', async () => {
      const r = await rpc(m[1], dados ? JSON.parse(dados) : {});
      res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.json));
    });
    return;
  }
  const p = u.pathname === '/' ? '/index.html' : u.pathname;
  const f = path.join(pasta, path.normalize(p));
  if (!f.startsWith(pasta) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  let corpo = fs.readFileSync(f);
  // o site de teste fala com este servidor, não com o Supabase real
  if (p === '/nuvem.js') corpo = Buffer.from(corpo.toString().replace('https://otytppcftpqtdpmfxkic.supabase.co', 'http://localhost:' + porta));
  res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(corpo);
}).listen(porta, () => console.log('Servidor de teste em http://localhost:' + porta + ' (site: ' + pasta + ')'));
