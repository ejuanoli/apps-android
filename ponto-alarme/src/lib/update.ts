import Constants from 'expo-constants';
import { Platform } from 'react-native';

import PontoAlarm from '../../modules/ponto-alarm';

/**
 * Atualização pelo GitHub Releases: o app consulta as releases deste repositório, baixa o APK e abre o instalador
 * do Android (que só aceita APK assinado com a mesma chave do app instalado).
 */

export const REPO = 'ejuanoli/apps-android';
/** O repositório reúne mais de um app: as releases do Ponto Alarme têm a tag "ponto-v1.2.0". */
export const TAG_PREFIX = 'ponto-v';
export const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/`;
export const PRIVACY_URL = `https://github.com/${REPO}/blob/main/ponto-alarme/store/politica-de-privacidade.md`;

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0';
const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

export const SELF_UPDATE = Platform.OS === 'android' || DEMO;

export type UpdateInfo = { version: string; notes: string; url: string; size: number };

const nums = (v: string) => v.replace(/^[^0-9]*/, '').split(/[-+]/)[0].split('.').map((p) => parseInt(p, 10) || 0);

/** -1, 0 ou 1: compara "1.2.10" com "1.2.9" número a número. */
export function compareVersions(a: string, b: string) {
  const x = nums(a);
  const y = nums(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] ?? 0;
    const q = y[i] ?? 0;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

type Release = { tag_name: string; draft: boolean; prerelease: boolean; body?: string; assets?: { name: string; size: number; browser_download_url: string }[] };

/** Procura a versão mais nova do Ponto Alarme nas releases. Devolve null se já está na última. */
export async function checkUpdate(): Promise<UpdateInfo | null> {
  if (DEMO) {
    await new Promise((r) => setTimeout(r, 700));
    return { version: '9.9.9', notes: 'Versão de demonstração.\n- Saída e retorno da refeição\n- Correções', url: `${DOWNLOAD_PREFIX}demo.apk`, size: 18_400_000 };
  }
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 403 || res.status === 429) throw new Error('O GitHub limitou as consultas. Tente de novo em alguns minutos.');
  if (!res.ok) throw new Error(`O GitHub respondeu com erro ${res.status}.`);
  const list = (await res.json()) as Release[];
  const mine = list
    .filter((r) => !r.draft && !r.prerelease && r.tag_name.startsWith(TAG_PREFIX))
    .sort((a, b) => compareVersions(b.tag_name.slice(TAG_PREFIX.length), a.tag_name.slice(TAG_PREFIX.length)));
  const best = mine[0];
  if (!best) return null;
  const version = best.tag_name.slice(TAG_PREFIX.length);
  if (compareVersions(version, APP_VERSION) <= 0) return null;
  const apk = best.assets?.find((a) => a.name.toLowerCase().endsWith('.apk') && a.browser_download_url.startsWith(DOWNLOAD_PREFIX));
  if (!apk) throw new Error(`A versão ${version} foi publicada, mas sem o arquivo APK.`);
  return { version, notes: best.body ?? '', url: apk.browser_download_url, size: apk.size };
}

/** Baixa o APK (o nativo confere se é este app e se é mais novo) e abre o instalador do Android. */
export async function downloadUpdate(info: UpdateInfo, onProgress: (done: number, total: number) => void): Promise<void> {
  if (DEMO || !PontoAlarm) {
    for (let i = 1; i <= 10; i++) {
      await new Promise((r) => setTimeout(r, 200));
      onProgress((info.size * i) / 10, info.size);
    }
    return;
  }
  const sub = PontoAlarm.addListener('onUpdateProgress', (e) => onProgress(e.done, e.total));
  try {
    await PontoAlarm.downloadUpdate(info.url, info.version);
  } finally {
    sub.remove();
  }
}

/** "started" abriu o instalador; "permission" abriu a tela para permitir instalar deste app. */
export function installUpdate(): 'started' | 'permission' | 'missing' {
  if (DEMO || !PontoAlarm) return 'started';
  return PontoAlarm.installUpdate() as 'started' | 'permission' | 'missing';
}
