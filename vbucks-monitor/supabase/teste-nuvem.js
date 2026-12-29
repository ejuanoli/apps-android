// Teste da sincronização (nuvem.js) contra um Supabase simulado: login, mesclagem entre dois aparelhos e conflito.
// Rodar: node supabase/teste-nuvem.js
const assert = require('assert');
const path = require('path');
const ARQ = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'nuvem.js');

/* ---------- Supabase simulado ---------- */
function servidor() {
  const usuarios = {}; // email -> {id, senha, confirmado}
  const docs = {}; // `${uid}|${chave}` -> {valor, versao}
  const tokens = {}; // token -> uid
  let n = 0;
  const bump = { aoLer: null }; // gancho para simular outro aparelho gravando entre o GET e o PATCH
  const resp = (status, json) => ({ ok: status >= 200 && status < 300, status, text: async () => (json === undefined ? '' : JSON.stringify(json)) });
  const novoToken = (uid, email) => {
    const t = 'tk' + ++n;
    tokens[t] = uid;
    return { access_token: t, refresh_token: 'rf' + t, expires_in: 3600, user: { id: uid, email } };
  };
  const fetch = async (url, init) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : null;
    const auth = (init.headers.Authorization || '').replace('Bearer ', '');
    if (u.pathname === '/auth/v1/signup') {
      if (usuarios[body.email]) return resp(422, { error_code: 'user_already_exists', msg: 'User already registered' });
      usuarios[body.email] = { id: 'u' + ++n, senha: body.password, confirmado: !servidor.exigeConfirmacao };
      return servidor.exigeConfirmacao ? resp(200, { id: usuarios[body.email].id, email: body.email }) : resp(200, novoToken(usuarios[body.email].id, body.email));
    }
    if (u.pathname === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') {
        const us = usuarios[body.email];
        if (!us || us.senha !== body.password) return resp(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        if (!us.confirmado) return resp(400, { error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
        return resp(200, novoToken(us.id, body.email));
      }
      const ant = Object.keys(tokens).find((t) => 'rf' + t === body.refresh_token);
      if (!ant) return resp(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
      const uid = tokens[ant];
      const email = Object.keys(usuarios).find((e) => usuarios[e].id === uid);
      return resp(200, novoToken(uid, email));
    }
    if (u.pathname === '/auth/v1/logout') return resp(204);
    if (u.pathname === '/auth/v1/recover') return resp(200, {});
    if (u.pathname === '/rest/v1/vbm_documentos') {
      const uid = tokens[auth];
      if (!uid) return resp(401, { code: 'PGRST301', message: 'JWT expired' });
      if (servidor.semTabela) return resp(404, { code: 'PGRST205', message: 'Could not find the table' });
      const meus = () => Object.keys(docs).filter((k) => k.startsWith(uid + '|'));
      if (init.method === 'GET') {
        const lista = meus().map((k) => ({ chave: k.split('|')[1], valor: JSON.parse(JSON.stringify(docs[k].valor)), versao: docs[k].versao }));
        if (bump.aoLer) { const f = bump.aoLer; bump.aoLer = null; f(uid); }
        return resp(200, lista);
      }
      if (init.method === 'POST') {
        const k = uid + '|' + body.chave;
        if (docs[k]) return resp(409, { code: '23505' });
        docs[k] = { valor: body.valor, versao: 1 };
        return resp(201);
      }
      if (init.method === 'PATCH') {
        const chave = u.searchParams.get('chave').replace('eq.', '');
        const v = Number(u.searchParams.get('versao').replace('eq.', ''));
        const k = uid + '|' + chave;
        if (!docs[k] || docs[k].versao !== v) return resp(200, []);
        docs[k] = { valor: body.valor, versao: v + 1 };
        return resp(200, [{ chave, versao: v + 1 }]);
      }
    }
    return resp(404, {});
  };
  return { fetch, docs, usuarios, bump, tokens };
}

/* ---------- um "aparelho": Nuvem própria com armazenamento e relógio próprios ---------- */
let relogio = 1_000_000;
function aparelho(srv, inicial) {
  delete require.cache[require.resolve(ARQ)];
  const N = require(ARQ);
  const mem = {};
  const estado = JSON.parse(JSON.stringify(inicial));
  N._testar.cfg.fetch = srv.fetch;
  N._testar.cfg.agora = () => relogio;
  N._testar.cfg.guardar = { get: (k) => (mem[k] === undefined ? null : JSON.parse(JSON.stringify(mem[k]))), set: (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); } };
  N.configurar({ ler: () => JSON.parse(JSON.stringify(estado)), aplicar: (novo) => Object.assign(estado, JSON.parse(JSON.stringify(novo))) });
  return { N, estado };
}
const tempo = (ms = 1000) => (relogio += ms);
const conta = (id, user, vb) => ({ id, user, mail: user + '@x.com', vbucks: vb, dia: 100, metas: [], missoes: 0, nivel: 0 });

(async () => {
  const srv = servidor();
  let ok = 0;
  const t = async (nome, fn) => { await fn(); ok++; console.log('  ok  ' + nome); };

  const vazio = { contas: [], logins: {}, tenho: {}, quero: {}, perfil: { nome: '', bio: '' }, raika: { ids: [], negado: {} } };

  await t('cadastro e login com mensagens em português', async () => {
    const a = aparelho(srv, vazio);
    assert.strictEqual((await a.N.entrar('x@x.com', 'errada')).msg, 'E-mail ou senha incorretos.');
    assert.strictEqual((await a.N.cadastrar('x@x.com', '123')).msg, 'A senha precisa ter pelo menos 6 caracteres.');
    assert.strictEqual((await a.N.cadastrar('x@x.com', 'senha123')).ok, true);
    assert.strictEqual((await a.N.cadastrar('x@x.com', 'senha123')).msg, 'Este e-mail já tem cadastro. Entre com a senha.');
    servidor.exigeConfirmacao = true;
    const c = await a.N.cadastrar('novo@x.com', 'senha123');
    assert.strictEqual(c.confirmar, true);
    assert.strictEqual((await a.N.entrar('novo@x.com', 'senha123')).msg.startsWith('Confirme seu e-mail'), true);
    servidor.exigeConfirmacao = false;
  });

  const A = aparelho(srv, { ...vazio, contas: [conta(1, 'Principal', 300), conta(2, 'Reserva', 100)], logins: { '2026-12-29': { 1: 1 } }, tenho: { cid_a: 1 }, perfil: { nome: 'Edu', bio: 'oi' } });
  await t('aparelho A envia seus dados no primeiro login', async () => {
    tempo();
    const r = await A.N.entrar('x@x.com', 'senha123');
    assert.strictEqual(r.ok, true);
    assert.strictEqual(Object.keys(srv.docs).length >= 4, true);
  });

  const B = aparelho(srv, vazio);
  await t('aparelho B novo recebe tudo da nuvem', async () => {
    tempo();
    await B.N.entrar('x@x.com', 'senha123');
    assert.deepStrictEqual(B.estado.contas.map((c) => c.user), ['Principal', 'Reserva']);
    assert.strictEqual(B.estado.perfil.nome, 'Edu');
    assert.deepStrictEqual(Object.keys(B.estado.tenho), ['cid_a']);
    assert.strictEqual(B.estado.logins['2026-12-29'][1], 1);
  });

  await t('alterações em aparelhos diferentes se juntam (conta, nova conta, exclusão, tenho)', async () => {
    tempo(); B.estado.contas[0].vbucks = 450; B.estado.contas.push(conta(3, 'Nova', 50)); B.estado.contas = B.estado.contas.filter((c) => c.id !== 2); B.estado.tenho.cid_b = 1;
    await B.N.sincronizar();
    tempo(); A.estado.logins['2026-12-29'][2] = 1; A.estado.quero.cid_q = 1; delete A.estado.tenho.cid_a;
    await A.N.sincronizar();
    assert.deepStrictEqual(A.estado.contas.map((c) => c.user + c.vbucks), ['Principal450', 'Nova50']);
    assert.deepStrictEqual(Object.keys(A.estado.tenho), ['cid_b']);
    tempo(); await B.N.sincronizar();
    assert.deepStrictEqual(Object.keys(B.estado.tenho), ['cid_b']);
    assert.deepStrictEqual(Object.keys(B.estado.quero), ['cid_q']);
    assert.strictEqual(B.estado.logins['2026-12-29'][2], 1);
  });

  await t('editar uma conta depois da exclusão em outro aparelho a mantém; excluir depois de editar a remove', async () => {
    tempo(); A.estado.contas.push(conta(4, 'Temp', 10)); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
    tempo(); B.estado.contas = B.estado.contas.filter((c) => c.id !== 4); await B.N.sincronizar();
    tempo(); A.estado.contas.find((c) => c.id === 4).vbucks = 99; await A.N.sincronizar(); // edição mais nova que a exclusão
    assert.strictEqual(A.estado.contas.some((c) => c.id === 4), true);
    tempo(); await B.N.sincronizar();
    assert.strictEqual(B.estado.contas.find((c) => c.id === 4).vbucks, 99);
    tempo(); A.estado.contas = A.estado.contas.filter((c) => c.id !== 4); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
    assert.strictEqual(B.estado.contas.some((c) => c.id === 4), false);
  });

  await t('a ordem das contas vale nos dois aparelhos', async () => {
    tempo(); A.estado.contas.reverse(); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
    assert.deepStrictEqual(B.estado.contas.map((c) => c.id), A.estado.contas.map((c) => c.id));
    assert.deepStrictEqual(B.estado.contas.map((c) => c.id), [3, 1]);
  });

  await t('desfazer um login (o dia muda) chega ao outro aparelho', async () => {
    tempo(); delete A.estado.logins['2026-12-29'][1]; await A.N.sincronizar(); tempo(); await B.N.sincronizar();
    assert.strictEqual(B.estado.logins['2026-12-29'][1], undefined);
    assert.strictEqual(B.estado.logins['2026-12-29'][2], 1);
  });

  await t('conflito de versão: outro aparelho grava entre a leitura e o envio, e o app tenta de novo sem perder nada', async () => {
    tempo(); A.estado.contas.find((c) => c.id === 1).vbucks = 1000;
    srv.bump.aoLer = (uid) => { const k = uid + '|contas'; const d = srv.docs[k]; const novo = JSON.parse(JSON.stringify(d.valor)); novo.itens[3].vbucks = 777; novo.itens[3]._t = relogio + 500; srv.docs[k] = { valor: novo, versao: d.versao + 1 }; };
    const r = await A.N.sincronizar();
    assert.strictEqual(r.ok, true);
    assert.strictEqual(A.estado.contas.find((c) => c.id === 1).vbucks, 1000);
    assert.strictEqual(A.estado.contas.find((c) => c.id === 3).vbucks, 777);
  });

  await t('token vencido é renovado sozinho', async () => {
    relogio += 2 * 3600 * 1000;
    const r = await A.N.sincronizar();
    assert.strictEqual(r.ok, true);
  });

  await t('sem a tabela no Supabase, a mensagem diz o que fazer', async () => {
    servidor.semTabela = true;
    const r = await A.N.sincronizar();
    servidor.semTabela = false;
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.msg.includes('vbm_schema.sql'), true);
    assert.strictEqual((await A.N.sincronizar()).ok, true);
  });

  await t('sair apaga a sessão e o aparelho deixa de sincronizar', async () => {
    await A.N.sair();
    assert.strictEqual(A.N.estado().logado, false);
    assert.strictEqual((await A.N.sincronizar()).ok, false);
  });

  console.log(`\n${ok} testes passaram.`);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
