// O alarme abre o app por pontoalarme://alarm (tela cheia sobre o bloqueio). Qualquer outro link, e a abertura normal
// pelo ícone, vai para o início.
//
// Atenção: o nome do esquema é "pontoalarme", então comparar com `includes('alarm')` mandava TODA abertura do app
// para a tela do alarme. Aqui o endereço é separado em partes e só o caminho exato "alarm" abre a tela do alarme.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const rest = String(path ?? '')
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '') // tira o esquema (pontoalarme://)
      .replace(/^\/+/, '')
      .split(/[?#]/)[0]
      .replace(/\/+$/, '');
    return rest === 'alarm' ? '/alarm' : '/';
  } catch {
    return '/';
  }
}
