import { Platform } from 'react-native';

import PontoAlarm, { type PontoAlarmNative } from '../../modules/ponto-alarm';
import { dueOf, type PlanEvent } from './schedule';

/**
 * Ponte com o alarme nativo (Android). Na web (prévias) entra uma simulação em memória, só para as
 * telas poderem ser vistas; ela não toca nada.
 */

export const isNative = Platform.OS === 'android' && !!PontoAlarm;

type Listener = (e: { reason: string }) => void;
type ProgressListener = (e: { done: number; total: number }) => void;

function createMock(): PontoAlarmNative {
  let plan: PlanEvent[] = [];
  let settings: Record<string, unknown> = {};
  let pending: Record<string, unknown> | null = null;
  const results: Record<string, { s: string; at: number }> = {};
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach((fn) => fn({ reason: 'changed' }));

  // Histórico fictício dos últimos dias úteis, para a tela de histórico não ficar vazia na prévia.
  const now = Date.now();
  for (let i = 1; i <= 10; i++) {
    const d = new Date(now - i * 86_400_000);
    const wd = d.getDay();
    if (wd === 0 || wd === 6) continue;
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const base = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    results[`${k}|in`] = { s: i === 4 ? 'missed' : 'ok', at: base + (8 * 60 + 12 + (i % 3) * 2) * 60_000 };
    results[`${k}|out`] = { s: 'ok', at: base + ((wd === 5 ? 17 * 60 : 17 * 60 + 45) + (i % 4)) * 60_000 };
  }

  return {
    setPlan(p, s) {
      plan = JSON.parse(p) as PlanEvent[];
      settings = JSON.parse(s) as Record<string, unknown>;
    },
    getState: () => JSON.stringify({ now: Date.now(), pending, results, settings }),
    confirm(key) {
      const k = key ?? (pending?.key as string | undefined);
      if (k && k !== 'teste') results[k] = { s: 'ok', at: Date.now() };
      pending = null;
      emit();
    },
    snooze() {
      emit();
    },
    skip(keys, on) {
      for (const k of keys) {
        if (on) results[k] = { s: 'skipped', at: Date.now() };
        else if (results[k]?.s === 'skipped') delete results[k];
      }
      emit();
    },
    test() {
      const ev = plan.find((e) => dueOf(e) > Date.now());
      pending = { key: ev?.key ?? 'teste', kind: ev?.kind ?? 'out', due: ev ? dueOf(ev) : Date.now(), attempt: 1, nextRing: Date.now() };
      emit();
    },
    stopRing() {
      pending = null;
      emit();
    },
    diagnostics: () =>
      JSON.stringify({
        notifications: true,
        fullScreen: true,
        dndAccess: false,
        dndFilter: 1,
        battery: false,
        alarmVolume: 5,
        alarmMax: 7,
        ringerMode: 0,
        manufacturer: 'xiaomi',
        sdk: 34,
      }),
    openSettings() {},
    downloadUpdate: async () => {},
    installUpdate: () => 'started',
    addListener(event: string, fn: Listener | ProgressListener) {
      if (event === 'onChange') listeners.add(fn as Listener);
      return { remove: () => void listeners.delete(fn as Listener) } as ReturnType<PontoAlarmNative['addListener']>;
    },
  };
}

export const alarm: PontoAlarmNative = isNative ? (PontoAlarm as PontoAlarmNative) : createMock();
