// Banco de teste: um Postgres em memória (PGlite) com o MESMO vbm_auth.sql do Supabase, acessado pelo papel "anon"
// como o PostgREST faz. Usado pelos testes e pelo servidor de teste.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function criarBanco() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create schema if not exists extensions; create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;`);
  await db.exec(readFileSync(fileURLToPath(new URL('./vbm_auth.sql', import.meta.url)), 'utf8'));
  const funcoes = ['vbm_registrar', 'vbm_entrar', 'vbm_sair', 'vbm_trocar_senha', 'vbm_perfil', 'vbm_definir_usuario', 'vbm_ler', 'vbm_gravar'];
  const ordem = { vbm_registrar: ['p_usuario', 'p_senha', 'p_email'], vbm_perfil: ['p_token'], vbm_definir_usuario: ['p_token', 'p_senha', 'p_usuario', 'p_email'], vbm_entrar: ['p_usuario', 'p_senha'], vbm_sair: ['p_token'], vbm_trocar_senha: ['p_token', 'p_atual', 'p_nova'], vbm_ler: ['p_token'], vbm_gravar: ['p_token', 'p_chave', 'p_valor', 'p_versao'] };
  /** Igual a POST /rest/v1/rpc/<nome> com a chave anon: devolve {status, json}. */
  async function rpc(nome, corpo) {
    if (!funcoes.includes(nome)) return { status: 404, json: { code: 'PGRST202', message: 'Could not find the function' } };
    const args = ordem[nome].map((k) => (corpo && corpo[k] !== undefined ? (k === 'p_valor' ? JSON.stringify(corpo[k]) : corpo[k]) : null));
    const marcas = ordem[nome].map((k, i) => '$' + (i + 1) + (k === 'p_valor' ? '::jsonb' : k === 'p_versao' ? '::bigint' : '')).join(',');
    await db.exec('set role anon');
    try {
      const r = await db.query(`select public.${nome}(${marcas}) as r`, args);
      return { status: 200, json: r.rows[0].r };
    } finally { await db.exec('reset role'); }
  }
  return { db, rpc };
}
