-- V-Bucks Monitor: dados do app Android e do site, por usuário (Supabase Auth).
-- Execute UMA vez em: Supabase > SQL Editor > New query > Run.
-- Pode rodar de novo sem problema (é idempotente).

-- 1) Uma linha por usuário e por "documento" (contas, logins, tenho, quero, perfil, raika, dias).
create table if not exists public.vbm_documentos (
  user_id       uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  chave         text        not null check (chave in ('contas', 'logins', 'tenho', 'quero', 'perfil', 'raika', 'dias')),
  valor         jsonb       not null default '{}'::jsonb check (octet_length(valor::text) < 5000000),
  versao        bigint      not null default 1,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);

-- 2) A cada alteração, sobe a versão e a data (o app usa a versão para não sobrescrever o que outro aparelho salvou).
create or replace function public.vbm_documentos_toca()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  if tg_op = 'UPDATE' then
    new.versao := old.versao + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists vbm_documentos_toca on public.vbm_documentos;
create trigger vbm_documentos_toca
  before insert or update on public.vbm_documentos
  for each row execute function public.vbm_documentos_toca();

-- 3) Segurança: cada usuário só enxerga e altera as próprias linhas. O papel anônimo não tem acesso nenhum.
alter table public.vbm_documentos enable row level security;

drop policy if exists vbm_documentos_dono on public.vbm_documentos;
create policy vbm_documentos_dono on public.vbm_documentos
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.vbm_documentos from anon;
grant select, insert, update, delete on public.vbm_documentos to authenticated;
