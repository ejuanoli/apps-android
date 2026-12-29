// Servidor de teste: finge ser o Supabase (login + tabela vbm_documentos) e serve o site gerado por site/build-site.js.
// Serve para testar o site e o app sem mexer no banco de verdade. NÃO usa a nuvem real.
// Uso: node supabase/servidor-teste.js <pasta-do-site> [porta]
const http = require('http');
const fs = require('fs');
const path = require('path');

const pasta = path.resolve(process.argv[2] || path.join(__dirname, '..', 'site', 'dist'));
const porta = Number(process.argv[3] || 5190);
const usuarios = {};
const docs = {};
const tokens = {};
let n = 0;
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };

function novoToken(uid, email) {
  const t = 'tk' + ++n;
  tokens[t] = uid;
  return { access_token: t, refresh_token: 'rf' + t, expires_in: 3600, user: { id: uid, email } };
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const json = (status, obj) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };

  if (!u.pathname.startsWith('/auth/') && !u.pathname.startsWith('/rest/')) {
    let p = u.pathname === '/' ? '/index.html' : u.pathname;
    const f = path.join(pasta, path.normalize(p));
    if (!f.startsWith(pasta) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    let corpo = fs.readFileSync(f);
    // o site de teste fala com este servidor, não com o Supabase real
    if (p === '/nuvem.js') corpo = Buffer.from(corpo.toString().replace('https://otytppcftpqtdpmfxkic.supabase.co', 'http://localhost:' + porta));
    res.writeHead(200, { 'Content-Type': tipos[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(corpo);
  }

  let dados = '';
  req.on('data', (c) => (dados += c));
  req.on('end', () => {
    const body = dados ? JSON.parse(dados) : null;
    const auth = (req.headers.authorization || '').replace('Bearer ', '');
    if (u.pathname === '/auth/v1/signup') {
      if (usuarios[body.email]) return json(422, { error_code: 'user_already_exists', msg: 'User already registered' });
      usuarios[body.email] = { id: 'u' + ++n, senha: body.password };
      return json(200, novoToken(usuarios[body.email].id, body.email));
    }
    if (u.pathname === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') {
        const us = usuarios[body.email];
        if (!us || us.senha !== body.password) return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        return json(200, novoToken(us.id, body.email));
      }
      const ant = Object.keys(tokens).find((t) => 'rf' + t === body.refresh_token);
      if (!ant) return json(400, { error_code: 'refresh_token_not_found' });
      const uid = tokens[ant];
      return json(200, novoToken(uid, Object.keys(usuarios).find((e) => usuarios[e].id === uid)));
    }
    if (u.pathname === '/auth/v1/logout') return json(204);
    if (u.pathname === '/auth/v1/recover') return json(200, {});
    if (u.pathname === '/rest/v1/vbm_documentos') {
      const uid = tokens[auth];
      if (!uid) return json(401, { code: 'PGRST301', message: 'JWT invalid' });
      const meus = Object.keys(docs).filter((k) => k.startsWith(uid + '|'));
      if (req.method === 'GET') return json(200, meus.map((k) => ({ chave: k.split('|')[1], valor: docs[k].valor, versao: docs[k].versao })));
      if (req.method === 'POST') {
        const k = uid + '|' + body.chave;
        if (docs[k]) return json(409, { code: '23505' });
        docs[k] = { valor: body.valor, versao: 1 };
        return json(201);
      }
      if (req.method === 'PATCH') {
        const chave = u.searchParams.get('chave').replace('eq.', '');
        const v = Number(u.searchParams.get('versao').replace('eq.', ''));
        const k = uid + '|' + chave;
        if (!docs[k] || docs[k].versao !== v) return json(200, []);
        docs[k] = { valor: body.valor, versao: v + 1 };
        return json(200, [{ chave, versao: v + 1 }]);
      }
    }
    json(404, {});
  });
}).listen(porta, () => console.log('Servidor de teste em http://localhost:' + porta + ' (site: ' + pasta + ')'));
