# Supabase do V-Bucks Monitor

O app e o site guardam as contas na nuvem pelo Supabase (projeto `otytppcftpqtdpmfxkic`), com **login por e-mail e senha** (Supabase Auth). Cada pessoa só enxerga os próprios dados (segurança por linha, RLS).

## Preparar o banco (uma vez)

1. Abra o Supabase > **SQL Editor** > **New query**.
2. Cole o conteúdo de [`vbm_schema.sql`](vbm_schema.sql) e clique em **Run**.

Isso cria a tabela `vbm_documentos` com a política que limita cada usuário às próprias linhas. Pode rodar de novo sem problema.

Enquanto o SQL não for executado, o login funciona, mas a sincronização mostra "O banco ainda não foi preparado".

## Cadastro e confirmação de e-mail

Por padrão o Supabase exige confirmar o e-mail: a pessoa cria a conta, recebe uma mensagem e toca no link antes de entrar. Para dispensar a confirmação (uso pessoal), desligue em **Authentication > Providers > Email > Confirm email**.

Para conferir o que o Supabase está exigindo: `https://otytppcftpqtdpmfxkic.supabase.co/auth/v1/settings` (campo `mailer_autoconfirm`).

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

A chave que aparece em `nuvem.js` é a chave pública (`anon`) do projeto: ela é feita para ficar no navegador. Quem protege os dados é a política da tabela, não o sigilo da chave. **Nunca** coloque a chave `service_role` no app ou no site.

## Testes

```bash
node supabase/teste-nuvem.js          # sincronização entre dois aparelhos, conflito e token vencido
node site/build-site.js /tmp/site && node supabase/servidor-teste.js /tmp/site   # site contra um Supabase simulado em http://localhost:5190
```
