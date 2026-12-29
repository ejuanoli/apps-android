# Apps Android

Dois aplicativos Android de uso pessoal, em um só repositório. Cada um tem a própria pasta, o próprio README e a própria versão.

| App | O que faz | Pasta |
| --- | --- | --- |
| **V-Bucks Monitor** | Controle de V-Bucks de várias contas de Fortnite, login diário do Salve o Mundo, loja, catálogo de itens e cofre de senhas. Sincroniza com o [site](https://ejuanoli.github.io/vbucks_monitor/) pelo Supabase | [`vbucks-monitor/`](vbucks-monitor) |
| **Ponto Alarme** | Alarme para bater o ponto (entrada, saída e refeição), que toca até no modo silencioso | [`ponto-alarme/`](ponto-alarme) |

## Baixar e instalar

Os APKs ficam em [Releases](../../releases). Cada app usa um prefixo de tag diferente:

| App | Tag da release | Arquivo |
| --- | --- | --- |
| V-Bucks Monitor | `v1.6.10` (só o número) | `V-Bucks-Monitor-1.6.10.apk` |
| Ponto Alarme | `ponto-v1.1.0` | `Ponto-Alarme-1.1.0.apk` |

Dentro dos apps há um botão para atualizar: **Perfil › Aplicativo** no V-Bucks Monitor e **Ajustes › Atualização do app** no Ponto Alarme. Eles consultam as releases deste repositório (cada um só olha as tags do próprio app), baixam o APK e abrem o instalador do Android. O Android só instala por cima se o APK tiver a mesma assinatura do app instalado.

## Publicar uma versão

1. Aumente a versão no app (`vbucks-monitor/app/build.gradle` ou `ponto-alarme/app.json`).
2. Gere o APK com o `publicar.ps1` da pasta do app.
3. Crie uma release no GitHub com a tag do app (tabela acima), anexe o APK e escreva as novidades na descrição; o app mostra esse texto antes de atualizar. Nas releases do Ponto Alarme, desmarque **Set as the latest release**, para a release "mais recente" do repositório continuar sendo a do V-Bucks Monitor.

## Assinatura

- **V-Bucks Monitor**: assinado com a chave debug do computador que compila (`~/.android/debug.keystore`).
- **Ponto Alarme**: assinado com uma chave própria em `%USERPROFILE%\.ponto-alarme\` (fora do Git).

Guarde cópias dessas chaves: sem a mesma chave, o Android recusa a atualização por cima.

## Privacidade

Nenhum dos apps tem servidor, conta ou análise de uso. Os dados ficam no aparelho. Veja o README de cada app.
