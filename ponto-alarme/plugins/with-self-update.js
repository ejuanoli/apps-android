// Permissão para abrir o instalador do Android: a atualização pelo GitHub (Ajustes > Atualização do app) baixa o APK
// da release e pede ao Android para instalar por cima.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withSelfUpdate(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    const perms = (manifest['uses-permission'] ||= []);
    if (!perms.some((p) => p.$['android:name'] === 'android.permission.REQUEST_INSTALL_PACKAGES')) {
      perms.push({ $: { 'android:name': 'android.permission.REQUEST_INSTALL_PACKAGES' } });
    }
    return c;
  });
};
