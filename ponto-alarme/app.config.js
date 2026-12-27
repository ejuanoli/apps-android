// Configuração dinâmica sobre o app.json: assinatura de release com a chave própria e permissão para o instalador
// (a atualização pelo GitHub, em Ajustes, abre o instalador do Android).
module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins || []), './plugins/with-release-signing', './plugins/with-self-update'],
});
