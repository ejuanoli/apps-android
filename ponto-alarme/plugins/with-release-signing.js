// Assinatura do build de release com a chave própria (não a debug).
//
// A chave fica FORA do repositório, em ~/.ponto-alarme/keystore.properties (nunca vai para o Git):
//   storeFile=C:/Users/voce/.ponto-alarme/upload.jks
//   storePassword=...
//   keyAlias=ponto-upload
//   keyPassword=...
// Sem esse arquivo o build de release cai na chave debug (serve só para testar).
const { withAppBuildGradle } = require('expo/config-plugins');

const HEADER = `
def pontoKeystoreProps = new Properties()
def pontoKeystoreFile = new File(System.getProperty("user.home"), ".ponto-alarme/keystore.properties")
if (pontoKeystoreFile.exists()) { pontoKeystoreFile.withInputStream { pontoKeystoreProps.load(it) } }
def pontoTemChave = pontoKeystoreProps['storeFile'] != null
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let s = c.modResults.contents;
    if (s.includes('pontoTemChave')) return c;
    s = s.replace(/\nandroid \{\n/, `\n${HEADER}\nandroid {\n`);
    s = s.replace(
      /signingConfigs \{\n(\s*)debug \{/,
      `signingConfigs {\n$1release {\n$1    if (pontoTemChave) {\n$1        storeFile file(pontoKeystoreProps['storeFile'])\n$1        storePassword pontoKeystoreProps['storePassword']\n$1        keyAlias pontoKeystoreProps['keyAlias']\n$1        keyPassword pontoKeystoreProps['keyPassword']\n$1    }\n$1}\n$1debug {`,
    );
    s = s.replace(/(buildTypes \{[\s\S]*?\n\s+release \{[\s\S]*?)signingConfig signingConfigs\.debug/, `$1signingConfig pontoTemChave ? signingConfigs.release : signingConfigs.debug`);
    c.modResults.contents = s;
    return c;
  });
};
