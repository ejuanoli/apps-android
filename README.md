# V-Bucks Monitor

Aplicativo Android (WebView + HTML/JS, com alarmes e rede em Java) para controlar os V-Bucks de várias contas de Fortnite, acompanhar o login diário do Salve o Mundo, a loja e o catálogo de itens.

Tudo fica **só no aparelho**: contas, observações, objetivos, coleção e senhas. Não existe servidor próprio.

## O que o app faz

- **Contas**: V-Bucks, previsão, dias até cada objetivo, nível da conta, etiqueta, observações, histórico de movimentações, último login e ordem personalizada.
- **Login diário** (Salve o Mundo): +100 V-Bucks e +1 missão por login confirmado (máximo de 3 missões), sequência de dias e lembretes cada vez mais insistentes.
- **Notificações**: missões de V-Bucks às 21:00 (BRT), lembretes de login, aviso quando um item da lista de desejos entra na loja.
- **Loja** (Fortnite-API) com ordem lógica, filtros por categoria e marcação "Tenho / Não tenho".
- **Itens**: catálogo completo do jogo (sem preços), com lista de desejos.
- **Perfil**: foto, conta Epic lida pelo [Raika Checker](https://api.raika.gg/docs) (a chave fica só no aparelho) e imagens do armário.
- **Senhas**: cofre criptografado (Android Keystore), liberado só com o PIN, padrão ou biometria do aparelho, fora de qualquer backup.
- **Atualização dentro do app**: o botão em *Perfil › Aplicativo* consulta a última release deste repositório, baixa o APK e abre o instalador.

## Instalar

1. Abra a página de [Releases](https://github.com/ejuanoli/apps-android/releases) e baixe o `.apk` da versão mais nova do V-Bucks Monitor (tags `v1.2.0`, sem prefixo).
2. Instale no Android (permita instalar de fontes desconhecidas para o navegador/gerenciador de arquivos, se o Android pedir).
3. Nas próximas versões, use **Perfil › Aplicativo › Verificar atualizações**.

## Compilar

Requisitos: JDK 17 ou superior e Android SDK (compileSdk 36).

```bash
# crie local.properties com o caminho do SDK
echo "sdk.dir=C:/caminho/para/Android/Sdk" > local.properties

./gradlew assembleRelease
# APK em app/build/outputs/apk/release/app-release.apk
```

O build `release` é assinado com a **chave debug** da máquina (`~/.android/debug.keystore`). O Android só aceita uma atualização assinada com a mesma chave do app instalado, então **sempre compile as versões publicadas na mesma máquina** (ou guarde uma cópia dessa chave). Quem compilar por conta própria terá uma chave diferente e precisará desinstalar a versão publicada antes.

## Publicar uma versão

1. Aumente `versionCode` e `versionName` em `app/build.gradle`.
2. Rode `./publicar.ps1` (gera `dist/V-Bucks-Monitor-<versão>.apk`; se o `gh` estiver instalado, cria a release sozinho).
3. Sem o `gh`: crie a release no GitHub com a tag `v<versão>` (exemplo `v1.2.0`), cole as novidades na descrição e anexe o APK. O app compara a tag com a versão instalada.

## Privacidade

- Nenhuma conta, e-mail ou senha é enviado a servidores do projeto.
- A chave do Raika e as senhas ficam apenas no aparelho e não entram no backup do Android.
- O app só acessa: `fortnite-api.com` (loja e catálogo), `vbucksdaily.com` (missões), `api.raika.gg` (somente quando você toca em atualizar) e `api.github.com` (verificar atualização).
