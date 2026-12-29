# Supabase do V-Bucks Monitor

O app e o site guardam as contas na nuvem pelo Supabase (projeto `otytppcftpqtdpmfxkic`). O login é feito **numa tabela SQL do próprio banco**, com **usuário (ou e-mail) e senha**, e **não envia e-mail de confirmação**.

## Preparar o banco (uma vez)

1. Abra o Supabase > **SQL Editor** > **New query**.
2. Cole o conteúdo de [`vbm_auth.sql`](vbm_auth.sql) e clique em **Run**.

Pode rodar de novo sem problema. Enquanto o SQL não for executado, o app e o site avisam "O banco ainda não foi preparado".

> Se você chegou a rodar o arquivo antigo `vbm_schema.sql` (login pelo Supabase Auth), pode apagar a tabela dele: `drop table if exists public.vbm_documentos;`. Ela não é mais usada.

## Como o login funciona

- `vbm_usuarios`: **usuário** (nome para entrar), **e-mail opcional** (também serve para entrar; nenhuma mensagem é enviada) e a senha **somente como hash bcrypt**. A senha em si nunca é guardada. Maiúsculas não diferenciam.
- `vbm_sessoes`: ao entrar, o banco gera um token aleatório (guardamos só o hash dele) que vale por 90 dias.
- `vbm_dados`: os dados de cada usuário (um documento por chave).
- As três tabelas ficam **fechadas** (segurança por linha ligada e sem nenhuma política): ninguém lê nem altera nada diretamente. O app e o site só chamam as funções `vbm_registrar`, `vbm_entrar`, `vbm_sair`, `vbm_trocar_senha`, `vbm_definir_usuario`, `vbm_perfil`, `vbm_ler` e `vbm_gravar`, que conferem o token e só devolvem os dados do dono.
- Depois de **5 senhas erradas** a conta trava por 10 minutos.
- Trocar a senha pelo app (Perfil › Conta na nuvem › Trocar a senha) desconecta os outros aparelhos.

## Sincronização em tempo real

Com o app (ou o site) aberto, ele pergunta ao banco a cada ~4 segundos só as versões dos documentos (função `vbm_versoes`, bem leve). Se mudou algo em outro aparelho, sincroniza na hora, então o que você altera no site aparece no celular em poucos segundos, e vice-versa. As alterações locais são enviadas em menos de 1 segundo. Se a função `vbm_versoes` ainda não existir no seu Supabase, rode o `vbm_auth.sql` de novo.

## Atribuir usuário e e-mail

No app (Perfil › Conta na nuvem › Atribuir usuário / e-mail) ou no site (menu do seu nome › Atribuir usuário / e-mail) dá para definir o usuário e o e-mail da conta. Exige a senha atual e não deixa repetir um nome ou e-mail que outra pessoa usa. Contas criadas antes só com e-mail passam a ter esse e-mail cadastrado e podem ganhar um usuário.

## Esqueci a senha

Como não há e-mail, a senha é redefinida por quem tem acesso ao projeto, no **SQL Editor**:

```sql
select public.vbm_admin_redefinir('seu_usuario', 'nova senha');
```

Essa função não pode ser chamada pelo app nem pelo site (só pelo SQL Editor). Ela também desconecta todos os aparelhos daquele usuário.

## O que é sincronizado

| Documento | Conteúdo | Como mescla |
| --- | --- | --- |
| `contas` | contas, V-Bucks, nível, etiqueta, observações, histórico, objetivos, missões, ordem | por conta (a alteração mais nova vence); exclusões são lembradas por 45 dias |
| `logins` | login diário dos últimos 60 dias | por dia |
| `tenho` / `quero` | coleção e lista de desejos | por item |
| `perfil` | nome, sobre e foto | o mais novo vence |
| `raika` | itens e resumo da conta Epic lida pelo Raika (sem a chave) | o mais novo vence |
| `dias` | missões de V-Bucks do dia (o app grava; o site lê) | união por data |

**Não** vão para a nuvem: as senhas do cofre, a chave do Raika, a chave da Fortnite-API e as configurações de notificação. Ficam só no aparelho.

## Chave `anon`

A chave que aparece em `nuvem.js` é a chave pública (`anon`) do projeto: ela é feita para ficar no navegador. Quem protege os dados são as funções do banco, não o sigilo da chave. **Nunca** coloque a chave `service_role` no app ou no site.

## Testes

Os testes rodam o **mesmo SQL** num Postgres em memória (PGlite):

```bash
cd supabase
npm i
npm test            # login, bloqueio, isolamento entre usuários, sessões, e o cliente nuvem.js com dois aparelhos
node ../site/build-site.js /tmp/site && node servidor-teste.mjs /tmp/site   # site contra o banco de teste, em http://localhost:5190
```
