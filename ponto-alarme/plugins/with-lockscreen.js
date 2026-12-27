// Deixa a tela do alarme abrir por cima do bloqueio e acender a tela (alarme com o celular travado).
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withLockscreen(config) {
  return withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application?.[0];
    const main = app?.activity?.find((a) => a.$['android:name'] === '.MainActivity');
    if (!main) throw new Error('with-lockscreen: MainActivity não encontrada no AndroidManifest.');
    main.$['android:showWhenLocked'] = 'true';
    main.$['android:turnScreenOn'] = 'true';
    return c;
  });
};
