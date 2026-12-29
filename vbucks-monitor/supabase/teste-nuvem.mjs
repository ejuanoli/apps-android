// Testa o cliente (nuvem.js) contra o SQL de verdade (vbm_auth.sql num Postgres em memória): login, mesclagem entre
// dois aparelhos, conflito de versão e sessão vencida.   Rodar: node teste-nuvem.mjs
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { criarBanco } from './banco-teste.mjs';

const require = createRequire(import.meta.url);
const ARQ = fileURLToPath(new URL('../app/src/main/assets/nuvem.js', import.meta.url));
const { db, rpc } = await criarBanco();

/** fetch falso: só entende /rest/v1/rpc/<função>, que vai para o Postgres. */
const gancho = { aposLer: null, semBanco: false };
const fetchFalso = async (url, init) => {
  const m = new URL(url).pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (!m) return { ok: false, status: 404, text: async () => '{}' };
  if (gancho.semBanco) return { ok: false, status: 404, text: async () => JSON.stringify({ code: 'PGRST202' }) };
  const r = await rpc(m[1], JSON.parse(init.body));
  if (m[1] === 'vbm_ler' && gancho.aposLer) { const f = gancho.aposLer; gancho.aposLer = null; await f(); }
  return { ok: r.status < 300, status: r.status, text: async () => JSON.stringify(r.json) };
};

let relogio = 1_000_000;
function aparelho(inicial) {
  delete require.cache[require.resolve(ARQ)];
  const N = require(ARQ);
  const mem = {};
  const estado = JSON.parse(JSON.stringify(inicial));
  N._testar.cfg.fetch = fetchFalso;
  N._testar.cfg.agora = () => relogio;
  N._testar.cfg.guardar = { get: (k) => (mem[k] === undefined ? null : JSON.parse(JSON.stringify(mem[k]))), set: (k, v) => { mem[k] = JSON.parse(JSON.stringify(v)); } };
  N.configurar({ ler: () => JSON.parse(JSON.stringify(estado)), aplicar: (novo) => Object.assign(estado, JSON.parse(JSON.stringify(novo))) });
  return { N, estado, mem };
}
const tempo = (ms = 1000) => (relogio += ms);
const conta = (id, user, vb) => ({ id, user, mail: user + '@x.com', vbucks: vb, dia: 100, metas: [], missoes: 0, nivel: 0 });
const vazio = { contas: [], logins: {}, tenho: {}, quero: {}, perfil: { nome: '', bio: '' }, raika: { ids: [], negado: {} } };

let ok = 0;
const t = async (nome, fn) => { await fn(); ok++; console.log('  ok  ' + nome); };

await t('cadastro e login (e-mail ou usuário) com mensagens em português, sem e-mail de confirmação', async () => {
  const a = aparelho(vazio);
  assert.strictEqual((await a.N.entrar('edu', 'errada')).msg, 'Usuário ou senha incorretos.');
  assert.strictEqual((await a.N.cadastrar('ab', 'senha123')).msg, 'O usuário precisa ter pelo menos 3 caracteres.');
  assert.strictEqual((await a.N.cadastrar('edu', '123')).msg, 'A senha precisa ter pelo menos 6 caracteres.');
  assert.strictEqual((await a.N.cadastrar('edu@exemplo.com', 'senha123')).ok, true); // entra direto, sem confirmar nada
  assert.strictEqual(a.N.estado().logado, true);
  assert.strictEqual((await a.N.cadastrar('EDU@exemplo.com', 'outra123')).msg, 'Este usuário já existe. Entre com a senha.');
  const b = aparelho(vazio);
  assert.strictEqual((await b.N.cadastrar('joao', 'senha123')).ok, true); // nome de usuário simples também vale
});

const A = aparelho({ ...vazio, contas: [conta(1, 'Principal', 300), conta(2, 'Reserva', 100)], logins: { '2026-12-29': { 1: 1 } }, tenho: { cid_a: 1 }, perfil: { nome: 'Edu', bio: 'oi' } });
await t('cadastro com usuário e e-mail separados, e atribuir um usuário a uma conta criada só com e-mail', async () => {
  const a = aparelho(vazio);
  assert.strictEqual((await a.N.cadastrar('maria', 'senha123', 'errado')).msg, 'Digite um e-mail válido (ou deixe em branco).');
  assert.strictEqual((await a.N.cadastrar('maria', 'senha123', 'maria@mail.com')).ok, true);
  assert.deepStrictEqual([a.N.estado().usuario, a.N.estado().email], ['maria', 'maria@mail.com']);
  const b = aparelho(vazio);
  assert.strictEqual((await b.N.entrar('maria@mail.com', 'senha123')).ok, true); // entra pelo e-mail
  assert.strictEqual(b.N.estado().usuario, 'maria');
  const c = aparelho(vazio);
  assert.strictEqual((await c.N.cadastrar('pedro@mail.com', 'senha123')).ok, true); // só e-mail, como antes
  assert.strictEqual(c.N.estado().usuario, 'pedro@mail.com');
  assert.strictEqual((await c.N.definirUsuario('errada', 'pedro', 'pedro@mail.com')).msg, 'A senha atual está incorreta.');
  assert.strictEqual((await c.N.definirUsuario('senha123', 'maria', '')).msg, 'Este usuário já existe. Entre com a senha.');
  assert.strictEqual((await c.N.definirUsuario('senha123', 'pedro', 'pedro@mail.com')).ok, true);
  assert.deepStrictEqual([c.N.estado().usuario, c.N.estado().email], ['pedro', 'pedro@mail.com']);
  const d = aparelho(vazio);
  assert.strictEqual((await d.N.entrar('pedro', 'senha123')).ok, true);
  await c.N.definirUsuario('senha123', 'pedro2', 'pedro@mail.com');
  await d.N.atualizarPerfil();
  assert.strictEqual(d.N.estado().usuario, 'pedro2'); // o outro aparelho vê o novo nome
});

await t('aparelho A envia seus dados no primeiro login', async () => {
  tempo();
  assert.strictEqual((await A.N.entrar('edu@exemplo.com', 'senha123')).ok, true);
  const n = await db.query('select count(*)::int as n from public.vbm_dados');
  assert.ok(n.rows[0].n >= 4);
});

const B = aparelho(vazio);
await t('aparelho B novo recebe tudo da nuvem', async () => {
  tempo();
  await B.N.entrar('edu@exemplo.com', 'senha123');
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

await t('editar depois da exclusão em outro aparelho mantém a conta; excluir depois de editar a remove', async () => {
  tempo(); A.estado.contas.push(conta(4, 'Temp', 10)); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
  tempo(); B.estado.contas = B.estado.contas.filter((c) => c.id !== 4); await B.N.sincronizar();
  tempo(); A.estado.contas.find((c) => c.id === 4).vbucks = 99; await A.N.sincronizar();
  assert.strictEqual(A.estado.contas.some((c) => c.id === 4), true);
  tempo(); await B.N.sincronizar();
  assert.strictEqual(B.estado.contas.find((c) => c.id === 4).vbucks, 99);
  tempo(); A.estado.contas = A.estado.contas.filter((c) => c.id !== 4); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
  assert.strictEqual(B.estado.contas.some((c) => c.id === 4), false);
});

await t('a ordem das contas e o desfazer de um login valem nos dois aparelhos', async () => {
  tempo(); A.estado.contas.reverse(); await A.N.sincronizar(); tempo(); await B.N.sincronizar();
  assert.deepStrictEqual(B.estado.contas.map((c) => c.id), [3, 1]);
  tempo(); delete A.estado.logins['2026-12-29'][1]; await A.N.sincronizar(); tempo(); await B.N.sincronizar();
  assert.strictEqual(B.estado.logins['2026-12-29'][1], undefined);
  assert.strictEqual(B.estado.logins['2026-12-29'][2], 1);
});

await t('conflito de versão: outro aparelho grava entre a leitura e o envio, e o app tenta de novo sem perder nada', async () => {
  tempo(); A.estado.contas.find((c) => c.id === 1).vbucks = 1000;
  gancho.aposLer = async () => {
    const d = await db.query(`select valor, versao from public.vbm_dados where chave = 'contas' and user_id = (select id from public.vbm_usuarios where lower(usuario) = 'edu@exemplo.com')`);
    const valor = d.rows[0].valor; valor.itens[3].vbucks = 777; valor.itens[3]._t = relogio + 500;
    await db.query(`update public.vbm_dados set valor = $1::jsonb, versao = versao + 1 where chave = 'contas' and user_id = (select id from public.vbm_usuarios where lower(usuario) = 'edu@exemplo.com')`, [JSON.stringify(valor)]);
  };
  const r = await A.N.sincronizar();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(A.estado.contas.find((c) => c.id === 1).vbucks, 1000);
  assert.strictEqual(A.estado.contas.find((c) => c.id === 3).vbucks, 777);
});

await t('trocar a senha pelo app: a nova vale, a antiga não, e o outro aparelho precisa entrar de novo', async () => {
  assert.strictEqual((await A.N.trocarSenha('errada', 'novasenha1')).msg, 'A senha atual está incorreta.');
  assert.strictEqual((await A.N.trocarSenha('senha123', '123')).msg, 'A senha precisa ter pelo menos 6 caracteres.');
  assert.strictEqual((await A.N.trocarSenha('senha123', 'novasenha1')).ok, true);
  tempo(); const r = await B.N.sincronizar();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.msg, 'Sua sessão expirou. Entre de novo.');
  assert.strictEqual(B.N.estado().logado, false);
  assert.strictEqual((await B.N.entrar('edu@exemplo.com', 'senha123')).ok, false);
  assert.strictEqual((await B.N.entrar('edu@exemplo.com', 'novasenha1')).ok, true);
});

await t('5 senhas erradas travam a conta e a mensagem explica', async () => {
  const c = aparelho(vazio);
  await c.N.cadastrar('lucas', 'segredo1');
  const d = aparelho(vazio);
  for (let i = 0; i < 5; i++) await d.N.entrar('lucas', 'x' + i);
  assert.strictEqual((await d.N.entrar('lucas', 'segredo1')).msg, 'Muitas tentativas erradas. Espere 10 minutos e tente de novo.');
});

await t('sem as funções no Supabase, a mensagem diz o que fazer', async () => {
  gancho.semBanco = true;
  const r = await A.N.sincronizar();
  gancho.semBanco = false;
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.msg.includes('vbm_auth.sql'), true);
  assert.strictEqual((await A.N.sincronizar()).ok, true);
});

await t('tempo real: o que um aparelho muda aparece no outro na próxima verificação, sem sincronização própria', async () => {
  const x = aparelho(vazio), y = aparelho(vazio);
  assert.strictEqual((await x.N.entrar('edu@exemplo.com', 'novasenha1')).ok, true);
  assert.strictEqual((await y.N.entrar('edu@exemplo.com', 'novasenha1')).ok, true);
  await x.N.sincronizar(); await y.N.sincronizar();
  await x.N.verificar(); await y.N.verificar(); // anotam as versões atuais
  x.estado.contas.push(conta(77, 'Nova_do_site', 5));
  tempo(); await x.N.sincronizar();
  const antes = y.estado.contas.length;
  await y.N.verificar(); await y.N.verificar(); // a primeira vê a mudança, a segunda a confirma e sincroniza
  assert.strictEqual(y.estado.contas.length, antes + 1);
  assert.ok(y.estado.contas.some((k) => k.id === 77));
  const f = fetchFalso; let chamadas = [];
  await y.N.verificar(); // nada mudou: não deve baixar nada
});

await t('alteração feita durante uma sincronização não é desfeita (clicar Pendente→Entrei→Pendente rápido)', async () => {
  const x = aparelho(vazio);
  assert.strictEqual((await x.N.entrar('edu@exemplo.com', 'novasenha1')).ok, true);
  await x.N.sincronizar();
  x.estado.contas.push(conta(901, 'Primeira', 1));
  tempo();
  gancho.aposLer = async () => { x.estado.contas.push(conta(902, 'Durante_o_envio', 2)); }; // usuário mexe com a rede em andamento
  assert.strictEqual((await x.N.sincronizar()).ok, true);
  assert.ok(x.estado.contas.some((k) => k.id === 902), 'a alteração feita durante a sincronização foi perdida');
  tempo(); await x.N.sincronizar();
  const y = aparelho(vazio);
  assert.strictEqual((await y.N.entrar('edu@exemplo.com', 'novasenha1')).ok, true);
  await y.N.sincronizar();
  assert.ok(y.estado.contas.some((k) => k.id === 902) && y.estado.contas.some((k) => k.id === 901));
});

await t('sair apaga a sessão, derruba o token no banco e o aparelho deixa de sincronizar', async () => {
  const antes = (await db.query('select count(*)::int as n from public.vbm_sessoes')).rows[0].n;
  await A.N.sair();
  await new Promise((r) => setTimeout(r, 100));
  const depois = (await db.query('select count(*)::int as n from public.vbm_sessoes')).rows[0].n;
  assert.strictEqual(depois, antes - 1);
  assert.strictEqual(A.N.estado().logado, false);
  assert.strictEqual((await A.N.sincronizar()).ok, false);
});

console.log(`\n${ok} testes passaram.`);
await db.close();
