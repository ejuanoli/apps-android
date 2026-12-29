// Testa o vbm_auth.sql de verdade, num Postgres em memória (PGlite), com os papéis anon/authenticated do Supabase.
// Uso: npm i && node teste-sql.mjs
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';

const sql = readFileSync(fileURLToPath(new URL('./vbm_auth.sql', import.meta.url)), 'utf8');
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create schema if not exists extensions;
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
`);
await db.exec(sql);
await db.exec(sql); // idempotente: rodar duas vezes não pode dar erro

let ok = 0;
const t = async (nome, fn) => { await fn(); ok++; console.log('  ok  ' + nome); };
const chamar = async (fn, ...args) => {
  // chama como o papel anon, igual ao app/site pelo PostgREST
  await db.exec('set role anon');
  try {
    const marcas = args.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select public.${fn}(${marcas}) as r`, args);
    return r.rows[0].r;
  } finally { await db.exec('reset role'); }
};

let tk, tk2;
await t('cadastro valida usuário e senha', async () => {
  assert.strictEqual((await chamar('vbm_registrar', 'ab', 'senha123')).erro, 'usuario_invalido');
  assert.strictEqual((await chamar('vbm_registrar', 'edu', '123')).erro, 'senha_curta');
  const r = await chamar('vbm_registrar', 'Edu@Exemplo.com', 'senha123');
  assert.ok(r.token && r.token.length === 64);
  tk = r.token;
  assert.strictEqual((await chamar('vbm_registrar', 'edu@exemplo.COM', 'outra123')).erro, 'usuario_existe'); // sem diferenciar maiúsculas
});

await t('a senha fica só como hash bcrypt', async () => {
  const r = await db.query('select senha_hash from public.vbm_usuarios');
  assert.ok(r.rows[0].senha_hash.startsWith('$2'));
  assert.ok(!r.rows[0].senha_hash.includes('senha123'));
  const s = await db.query('select token_hash from public.vbm_sessoes');
  assert.notStrictEqual(s.rows[0].token_hash, tk); // o token em si não é guardado
});

await t('login: certo, errado, usuário inexistente (mesma mensagem) e e-mail em maiúsculas', async () => {
  assert.strictEqual((await chamar('vbm_entrar', 'edu@exemplo.com', 'errada')).erro, 'credenciais');
  assert.strictEqual((await chamar('vbm_entrar', 'naoexiste', 'senha123')).erro, 'credenciais');
  const r = await chamar('vbm_entrar', 'EDU@exemplo.com', 'senha123');
  assert.ok(r.token);
  tk2 = r.token;
  assert.strictEqual(r.usuario, 'Edu@Exemplo.com');
});

await t('5 senhas erradas travam a conta por 10 minutos, até com a senha certa', async () => {
  await chamar('vbm_registrar', 'maria', 'segredo1');
  for (let i = 0; i < 5; i++) assert.strictEqual((await chamar('vbm_entrar', 'maria', 'x' + i)).erro, 'credenciais');
  assert.strictEqual((await chamar('vbm_entrar', 'maria', 'segredo1')).erro, 'bloqueado');
  await db.exec(`update public.vbm_usuarios set bloqueado_ate = now() - interval '1 minute' where usuario = 'maria'`);
  assert.ok((await chamar('vbm_entrar', 'maria', 'segredo1')).token);
});

await t('ler e gravar documentos com controle de versão', async () => {
  assert.deepStrictEqual(await chamar('vbm_ler', tk), []);
  assert.deepStrictEqual(await chamar('vbm_gravar', tk, 'contas', { itens: { 1: { id: 1 } } }, null), { ok: true, versao: 1 });
  assert.deepStrictEqual(await chamar('vbm_gravar', tk, 'contas', { x: 1 }, null), { conflito: true }); // já existe
  assert.deepStrictEqual(await chamar('vbm_gravar', tk, 'contas', { itens: { 1: { id: 1, v: 2 } } }, 1), { ok: true, versao: 2 });
  assert.deepStrictEqual(await chamar('vbm_gravar', tk2, 'contas', { velho: true }, 1), { conflito: true }); // versão antiga
  const l = await chamar('vbm_ler', tk2);
  assert.strictEqual(l.length, 1);
  assert.strictEqual(l[0].versao, 2);
  assert.strictEqual(l[0].valor.itens['1'].v, 2);
  assert.strictEqual((await chamar('vbm_gravar', tk, 'invalida', {}, null)).erro, 'chave');
});

await t('cada usuário só enxerga os próprios dados', async () => {
  const m = (await chamar('vbm_entrar', 'maria', 'segredo1')).token;
  assert.deepStrictEqual(await chamar('vbm_ler', m), []);
  await chamar('vbm_gravar', m, 'perfil', { nome: 'Maria' }, null);
  const dela = await chamar('vbm_ler', m);
  assert.deepStrictEqual(dela.map((d) => d.chave), ['perfil']);
  const dele = await chamar('vbm_ler', tk);
  assert.deepStrictEqual(dele.map((d) => d.chave), ['contas']);
});

await t('token inválido ou vencido é recusado; sair invalida', async () => {
  assert.strictEqual((await chamar('vbm_ler', 'tokenfalso')).erro, 'sessao');
  assert.strictEqual((await chamar('vbm_ler', null)).erro, 'sessao');
  await db.exec(`update public.vbm_sessoes set expira_em = now() - interval '1 second' where token_hash = encode(extensions.digest('${tk2}', 'sha256'), 'hex')`);
  assert.strictEqual((await chamar('vbm_ler', tk2)).erro, 'sessao');
  const novo = (await chamar('vbm_entrar', 'edu@exemplo.com', 'senha123')).token;
  await chamar('vbm_sair', novo);
  assert.strictEqual((await chamar('vbm_ler', novo)).erro, 'sessao');
});

await t('trocar senha: exige a atual, a nova vale e as outras sessões caem', async () => {
  assert.strictEqual((await chamar('vbm_trocar_senha', tk, 'errada', 'novasenha1')).erro, 'credenciais');
  assert.strictEqual((await chamar('vbm_trocar_senha', tk, 'senha123', '123')).erro, 'senha_curta');
  const outra = (await chamar('vbm_entrar', 'edu@exemplo.com', 'senha123')).token;
  assert.deepStrictEqual(await chamar('vbm_trocar_senha', tk, 'senha123', 'novasenha1'), { ok: true });
  assert.strictEqual((await chamar('vbm_ler', outra)).erro, 'sessao');
  assert.ok(Array.isArray(await chamar('vbm_ler', tk)));
  assert.strictEqual((await chamar('vbm_entrar', 'edu@exemplo.com', 'senha123')).erro, 'credenciais');
  assert.ok((await chamar('vbm_entrar', 'edu@exemplo.com', 'novasenha1')).token);
});

await t('o papel anon NÃO acessa as tabelas nem as funções internas', async () => {
  for (const q of ['select * from public.vbm_usuarios', 'select * from public.vbm_sessoes', 'select * from public.vbm_dados', `insert into public.vbm_dados (user_id, chave) values (gen_random_uuid(), 'contas')`, `select public.vbm_dono('x')`, `select public.vbm_admin_redefinir('edu@exemplo.com', 'hackeada')`, `select public.vbm_em_uso('edu', null)`, `select public.vbm_nova_sessao(gen_random_uuid())`]) {
    await db.exec('set role anon');
    let negado = false;
    try { const r = await db.query(q); negado = r.rows.length === 0 && q.startsWith('select * from'); } catch (e) { negado = /permission denied/i.test(String(e.message)); }
    await db.exec('reset role');
    assert.ok(negado, 'anon conseguiu: ' + q);
  }
});

await t('admin redefine uma senha esquecida (pelo SQL Editor) e derruba as sessões', async () => {
  const r = await db.query(`select public.vbm_admin_redefinir('edu@exemplo.com', 'senhanova9') as r`);
  assert.ok(r.rows[0].r.startsWith('Senha redefinida'));
  assert.strictEqual((await chamar('vbm_ler', tk)).erro, 'sessao');
  assert.ok((await chamar('vbm_entrar', 'edu@exemplo.com', 'senhanova9')).token);
});

await t('usuário e e-mail separados: entra com um ou com o outro; o e-mail é opcional e validado', async () => {
  assert.strictEqual((await chamar('vbm_registrar', 'ana', 'senha123', 'invalido')).erro, 'email_invalido');
  const r = await chamar('vbm_registrar', 'ana', 'senha123', 'Ana@Mail.com');
  assert.ok(r.token); assert.strictEqual(r.email, 'Ana@Mail.com');
  assert.ok((await chamar('vbm_entrar', 'ANA', 'senha123')).token);
  assert.strictEqual((await chamar('vbm_entrar', 'ana@mail.com', 'senha123')).usuario, 'ana');
  assert.strictEqual((await chamar('vbm_registrar', 'outra', 'senha123', 'ana@mail.com')).erro, 'email_existe');
  assert.strictEqual((await chamar('vbm_registrar', 'ana@mail.com', 'senha123')).erro, 'usuario_existe'); // nome igual ao e-mail de outra pessoa
});

await t('atribuir/alterar usuário e e-mail: exige a senha, não deixa repetir e mostra o perfil', async () => {
  const x = (await chamar('vbm_registrar', 'bruno@mail.com', 'senha123')).token; // criado só com e-mail no lugar do usuário
  assert.deepStrictEqual(await chamar('vbm_perfil', x), { usuario: 'bruno@mail.com', email: null });
  assert.strictEqual((await chamar('vbm_definir_usuario', x, 'errada', 'bruno', 'bruno@mail.com')).erro, 'credenciais');
  assert.strictEqual((await chamar('vbm_definir_usuario', x, 'senha123', 'ana', '')).erro, 'usuario_existe');
  assert.strictEqual((await chamar('vbm_definir_usuario', x, 'senha123', 'bruno', 'ana@mail.com')).erro, 'email_existe');
  assert.strictEqual((await chamar('vbm_definir_usuario', x, 'senha123', 'br', '')).erro, 'usuario_invalido');
  assert.deepStrictEqual(await chamar('vbm_definir_usuario', x, 'senha123', 'bruno', 'bruno@mail.com'), { ok: true, usuario: 'bruno', email: 'bruno@mail.com' });
  assert.deepStrictEqual(await chamar('vbm_perfil', x), { usuario: 'bruno', email: 'bruno@mail.com' });
  assert.ok((await chamar('vbm_entrar', 'bruno', 'senha123')).token);
  assert.strictEqual((await chamar('vbm_entrar', 'bruno@mail.com', 'senha123')).email, 'bruno@mail.com');
  assert.strictEqual((await chamar('vbm_perfil', 'falso')).erro, 'sessao');
});

await t('migração: rodar o SQL de novo preserva usuários antigos e copia o e-mail do usuário que era e-mail', async () => {
  await db.exec("insert into public.vbm_usuarios (usuario, senha_hash) values ('velho@casa.com', extensions.crypt('segredo1', extensions.gen_salt('bf')))");
  await db.exec(sql);
  const r = await db.query("select email from public.vbm_usuarios where usuario = 'velho@casa.com'");
  assert.strictEqual(r.rows[0].email, 'velho@casa.com');
  assert.ok((await chamar('vbm_entrar', 'velho@casa.com', 'segredo1')).token);
});

console.log(`\n${ok} testes passaram.`);
await db.close();
