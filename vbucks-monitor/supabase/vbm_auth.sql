-- V-Bucks Monitor: login por usuário/e-mail e senha guardados numa tabela SQL (sem e-mail de confirmação).
-- Execute UMA vez em: Supabase > SQL Editor > New query > Run. Pode rodar de novo sem problema.
--
-- Como funciona:
--   * vbm_usuarios guarda o usuário (nome de login), o e-mail (opcional) e a senha SOMENTE como hash bcrypt. Dá para entrar com um ou com o outro.
--   * O app e o site chamam funções (vbm_registrar, vbm_entrar, vbm_ler, vbm_gravar...). As tabelas ficam fechadas:
--     ninguém lê nem altera nada diretamente, só pelas funções, que conferem o token de sessão.
--   * Cada usuário só acessa os próprios dados. Depois de 5 senhas erradas a conta trava por 10 minutos.

create extension if not exists pgcrypto with schema extensions;

-- 1) Usuários
create table if not exists public.vbm_usuarios (
  id            uuid        primary key default gen_random_uuid(),
  usuario       text        not null check (char_length(usuario) between 3 and 120),
  senha_hash    text        not null,
  criado_em     timestamptz not null default now(),
  tentativas    int         not null default 0,
  bloqueado_ate timestamptz
);
create unique index if not exists vbm_usuarios_usuario_uq on public.vbm_usuarios (lower(usuario));

-- E-mail opcional (só serve para entrar com ele; nenhuma mensagem é enviada). Contas antigas cujo usuário era um e-mail passam a ter esse e-mail.
alter table public.vbm_usuarios add column if not exists email text;
create unique index if not exists vbm_usuarios_email_uq on public.vbm_usuarios (lower(email)) where email is not null;
update public.vbm_usuarios set email = usuario where email is null and usuario like '%_@_%.__%';

-- 2) Sessões (o token em si nunca é guardado: só o hash dele)
create table if not exists public.vbm_sessoes (
  token_hash text        primary key,
  user_id    uuid        not null references public.vbm_usuarios (id) on delete cascade,
  criado_em  timestamptz not null default now(),
  expira_em  timestamptz not null
);
create index if not exists vbm_sessoes_user_idx on public.vbm_sessoes (user_id);

-- 3) Dados: um documento por usuário e por chave (contas, logins, tenho, quero, perfil, raika, dias)
create table if not exists public.vbm_dados (
  user_id       uuid        not null references public.vbm_usuarios (id) on delete cascade,
  chave         text        not null check (chave in ('contas', 'logins', 'tenho', 'quero', 'perfil', 'raika', 'dias')),
  valor         jsonb       not null default '{}'::jsonb check (octet_length(valor::text) < 5000000),
  versao        bigint      not null default 1,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);

-- 4) Tabelas fechadas: com a segurança por linha ligada e SEM nenhuma política, o acesso direto é negado a todos.
alter table public.vbm_usuarios enable row level security;
alter table public.vbm_sessoes  enable row level security;
alter table public.vbm_dados    enable row level security;
revoke all on public.vbm_usuarios, public.vbm_sessoes, public.vbm_dados from public, anon, authenticated;

-- 5) Funções (rodam com o dono do banco, por isso conferem o token antes de qualquer coisa)

-- Usuário da sessão (null se o token for inválido ou tiver vencido)
create or replace function public.vbm_dono(p_token text)
returns uuid
language sql
stable
security definer
set search_path = public, extensions
as $$
  select s.user_id
  from public.vbm_sessoes s
  where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and s.expira_em > now()
$$;

create or replace function public.vbm_nova_sessao(p_user uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.vbm_sessoes where expira_em < now();
  insert into public.vbm_sessoes (token_hash, user_id, expira_em)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_user, now() + interval '90 days');
  return v_token;
end;
$$;

-- Disponibilidade de um nome/e-mail (ignora o próprio usuário p_eu)
create or replace function public.vbm_em_uso(p_valor text, p_eu uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1 from public.vbm_usuarios
    where (p_eu is null or id <> p_eu)
      and (lower(usuario) = lower(p_valor) or lower(coalesce(email, '')) = lower(p_valor))
  )
$$;

drop function if exists public.vbm_registrar(text, text);
create or replace function public.vbm_registrar(p_usuario text, p_senha text, p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_usuario text := btrim(coalesce(p_usuario, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_id uuid;
begin
  if char_length(v_usuario) < 3 or char_length(v_usuario) > 120 then
    return jsonb_build_object('erro', 'usuario_invalido');
  end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    return jsonb_build_object('erro', 'email_invalido');
  end if;
  if char_length(coalesce(p_senha, '')) < 6 or char_length(p_senha) > 200 then
    return jsonb_build_object('erro', 'senha_curta');
  end if;
  if public.vbm_em_uso(v_usuario, null) then return jsonb_build_object('erro', 'usuario_existe'); end if;
  if v_email is not null and public.vbm_em_uso(v_email, null) then return jsonb_build_object('erro', 'email_existe'); end if;
  begin
    insert into public.vbm_usuarios (usuario, email, senha_hash)
    values (v_usuario, v_email, extensions.crypt(p_senha, extensions.gen_salt('bf', 10)))
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('erro', 'usuario_existe');
  end;
  return jsonb_build_object('token', public.vbm_nova_sessao(v_id), 'usuario', v_usuario, 'email', v_email);
end;
$$;

create or replace function public.vbm_entrar(p_usuario text, p_senha text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  u public.vbm_usuarios%rowtype;
begin
  select * into u from public.vbm_usuarios
   where lower(usuario) = lower(btrim(coalesce(p_usuario, ''))) or lower(coalesce(email, '')) = lower(btrim(coalesce(p_usuario, '')))
   order by (lower(usuario) = lower(btrim(coalesce(p_usuario, '')))) desc
   limit 1;
  if not found then
    -- gasta o mesmo tempo de uma conferência real, para não revelar se o usuário existe
    perform extensions.crypt(coalesce(p_senha, ''), extensions.gen_salt('bf', 10));
    return jsonb_build_object('erro', 'credenciais');
  end if;
  if u.bloqueado_ate is not null and u.bloqueado_ate > now() then
    return jsonb_build_object('erro', 'bloqueado');
  end if;
  if u.senha_hash = extensions.crypt(coalesce(p_senha, ''), u.senha_hash) then
    update public.vbm_usuarios set tentativas = 0, bloqueado_ate = null where id = u.id;
    return jsonb_build_object('token', public.vbm_nova_sessao(u.id), 'usuario', u.usuario, 'email', u.email);
  end if;
  update public.vbm_usuarios
     set tentativas = case when tentativas + 1 >= 5 then 0 else tentativas + 1 end,
         bloqueado_ate = case when tentativas + 1 >= 5 then now() + interval '10 minutes' else bloqueado_ate end
   where id = u.id;
  return jsonb_build_object('erro', 'credenciais');
end;
$$;

create or replace function public.vbm_sair(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  delete from public.vbm_sessoes where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.vbm_trocar_senha(p_token text, p_atual text, p_nova text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
  v_hash text;
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  if char_length(coalesce(p_nova, '')) < 6 or char_length(p_nova) > 200 then return jsonb_build_object('erro', 'senha_curta'); end if;
  select senha_hash into v_hash from public.vbm_usuarios where id = v_user;
  if v_hash <> extensions.crypt(coalesce(p_atual, ''), v_hash) then return jsonb_build_object('erro', 'credenciais'); end if;
  update public.vbm_usuarios set senha_hash = extensions.crypt(p_nova, extensions.gen_salt('bf', 10)) where id = v_user;
  -- as outras sessões deixam de valer; a atual continua
  delete from public.vbm_sessoes where user_id = v_user and token_hash <> encode(extensions.digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end;
$$;

-- Quem está logado (usuário e e-mail atuais)
create or replace function public.vbm_perfil(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
  u public.vbm_usuarios%rowtype;
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  select * into u from public.vbm_usuarios where id = v_user;
  return jsonb_build_object('usuario', u.usuario, 'email', u.email);
end;
$$;

-- Atribui/altera o usuário (nome de login) e o e-mail. Exige a senha atual. E-mail vazio remove o e-mail.
create or replace function public.vbm_definir_usuario(p_token text, p_senha text, p_usuario text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
  v_usuario text := btrim(coalesce(p_usuario, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_hash text;
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  select senha_hash into v_hash from public.vbm_usuarios where id = v_user;
  if v_hash <> extensions.crypt(coalesce(p_senha, ''), v_hash) then return jsonb_build_object('erro', 'credenciais'); end if;
  if char_length(v_usuario) < 3 or char_length(v_usuario) > 120 then return jsonb_build_object('erro', 'usuario_invalido'); end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then return jsonb_build_object('erro', 'email_invalido'); end if;
  if public.vbm_em_uso(v_usuario, v_user) then return jsonb_build_object('erro', 'usuario_existe'); end if;
  if v_email is not null and public.vbm_em_uso(v_email, v_user) then return jsonb_build_object('erro', 'email_existe'); end if;
  update public.vbm_usuarios set usuario = v_usuario, email = v_email where id = v_user;
  return jsonb_build_object('ok', true, 'usuario', v_usuario, 'email', v_email);
exception when unique_violation then
  return jsonb_build_object('erro', 'usuario_existe');
end;
$$;

-- Todos os documentos do usuário da sessão
create or replace function public.vbm_ler(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('chave', chave, 'valor', valor, 'versao', versao)) from public.vbm_dados where user_id = v_user),
    '[]'::jsonb);
end;
$$;

-- Só as versões dos documentos (leve): o app e o site perguntam isto a cada poucos segundos para saber se algo mudou.
create or replace function public.vbm_versoes(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  return coalesce((select jsonb_object_agg(chave, versao) from public.vbm_dados where user_id = v_user), '{}'::jsonb);
end;
$$;

-- Grava um documento. p_versao = null cria; senão só grava se a versão ainda for a que o app leu (evita sobrescrever
-- o que outro aparelho salvou no meio) e devolve {"conflito": true} caso contrário.
create or replace function public.vbm_gravar(p_token text, p_chave text, p_valor jsonb, p_versao bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := public.vbm_dono(p_token);
  v_nova bigint;
begin
  if v_user is null then return jsonb_build_object('erro', 'sessao'); end if;
  if p_chave not in ('contas', 'logins', 'tenho', 'quero', 'perfil', 'raika', 'dias') then return jsonb_build_object('erro', 'chave'); end if;
  if p_valor is null or octet_length(p_valor::text) >= 5000000 then return jsonb_build_object('erro', 'tamanho'); end if;
  if p_versao is null then
    begin
      insert into public.vbm_dados (user_id, chave, valor) values (v_user, p_chave, p_valor);
    exception when unique_violation then
      return jsonb_build_object('conflito', true);
    end;
    return jsonb_build_object('ok', true, 'versao', 1);
  end if;
  update public.vbm_dados
     set valor = p_valor, versao = versao + 1, atualizado_em = now()
   where user_id = v_user and chave = p_chave and versao = p_versao
  returning versao into v_nova;
  if v_nova is null then return jsonb_build_object('conflito', true); end if;
  return jsonb_build_object('ok', true, 'versao', v_nova);
end;
$$;

-- Redefinir uma senha esquecida: só quem tem acesso ao SQL Editor do projeto consegue chamar (o app e o site não).
--   select public.vbm_admin_redefinir('meu_usuario', 'nova senha');
create or replace function public.vbm_admin_redefinir(p_usuario text, p_senha text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
begin
  if char_length(coalesce(p_senha, '')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  update public.vbm_usuarios
     set senha_hash = extensions.crypt(p_senha, extensions.gen_salt('bf', 10)), tentativas = 0, bloqueado_ate = null
   where lower(usuario) = lower(btrim(p_usuario)) or lower(coalesce(email, '')) = lower(btrim(p_usuario))
  returning id into v_id;
  if v_id is null then raise exception 'Usuário não encontrado'; end if;
  delete from public.vbm_sessoes where user_id = v_id;
  return 'Senha redefinida para ' || p_usuario;
end;
$$;

-- 6) Quem pode chamar o quê: o app e o site (papel anon) só chamam as funções de uso normal.
revoke all on function public.vbm_dono(text) from public, anon, authenticated;
revoke all on function public.vbm_nova_sessao(uuid) from public, anon, authenticated;
revoke all on function public.vbm_admin_redefinir(text, text) from public, anon, authenticated;
revoke all on function public.vbm_em_uso(text, uuid) from public, anon, authenticated;
revoke all on function public.vbm_registrar(text, text, text) from public;
revoke all on function public.vbm_perfil(text) from public;
revoke all on function public.vbm_definir_usuario(text, text, text, text) from public;
revoke all on function public.vbm_entrar(text, text) from public;
revoke all on function public.vbm_sair(text) from public;
revoke all on function public.vbm_trocar_senha(text, text, text) from public;
revoke all on function public.vbm_ler(text) from public;
revoke all on function public.vbm_versoes(text) from public;
revoke all on function public.vbm_gravar(text, text, jsonb, bigint) from public;
grant execute on function public.vbm_registrar(text, text, text) to anon, authenticated;
grant execute on function public.vbm_perfil(text) to anon, authenticated;
grant execute on function public.vbm_definir_usuario(text, text, text, text) to anon, authenticated;
grant execute on function public.vbm_entrar(text, text) to anon, authenticated;
grant execute on function public.vbm_sair(text) to anon, authenticated;
grant execute on function public.vbm_trocar_senha(text, text, text) to anon, authenticated;
grant execute on function public.vbm_ler(text) to anon, authenticated;
grant execute on function public.vbm_versoes(text) to anon, authenticated;
grant execute on function public.vbm_gravar(text, text, jsonb, bigint) to anon, authenticated;
