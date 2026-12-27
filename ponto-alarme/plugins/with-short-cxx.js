// Windows: o build C++ (CMake/ninja) falha com caminhos acima de 260 caracteres. Os objetos repetem o
// caminho do projeto dentro de android/app/.cxx; aqui eles vão para uma pasta curta na home do usuário.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withShortCxx(config) {
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('buildStagingDirectory')) {
      c.modResults.contents = c.modResults.contents.replace(
        /\nandroid \{\n/,
        '\nandroid {\n    externalNativeBuild { cmake { buildStagingDirectory = new File(System.getProperty("user.home"), ".ponto-cxx") } }\n',
      );
    }
    return c;
  });
};
