import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';

import { alarm } from './alarm';
import { dateKey, eventsOn, makePlan, mergeConfig, settingsOf, type Config, type NativeState } from './schedule';

const CONFIG_KEY = 'ponto.config.v1';

export type Diagnostics = {
  notifications: boolean;
  fullScreen: boolean;
  dndAccess: boolean;
  /** 1 tudo, 2 prioridade, 3 silêncio total, 4 só alarmes */
  dndFilter: number;
  battery: boolean;
  alarmVolume: number;
  alarmMax: number;
  ringerMode: number;
  manufacturer: string;
  sdk: number;
};

type Ctx = {
  ready: boolean;
  config: Config;
  setConfig: (update: (c: Config) => Config) => void;
  state: NativeState | null;
  /** relógio da tela, atualizado a cada 15 s */
  now: number;
  diag: Diagnostics | null;
  refreshDiag: () => void;
  confirm: (key?: string) => void;
  snooze: () => void;
  skipToday: (on: boolean) => void;
  todaySkipped: boolean;
  test: () => void;
  stopRing: () => void;
  openSettings: (kind: string) => void;
};

const PontoContext = createContext<Ctx | null>(null);

/** Quantos itens de permissão/ajuste ainda estão faltando para o alarme tocar com segurança. */
export function problemsOf(diag: Diagnostics | null) {
  if (!diag) return [] as string[];
  const out: string[] = [];
  if (!diag.notifications) out.push('notifications');
  if (!diag.fullScreen) out.push('fullscreen');
  if (!diag.battery) out.push('battery');
  if (diag.dndFilter === 3) out.push('dnd');
  return out;
}

export function PontoProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<Config>(() => mergeConfig(null));
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<NativeState | null>(null);
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const configRef = useRef(config);

  const refresh = useCallback(() => {
    try {
      setState(JSON.parse(alarm.getState()) as NativeState);
    } catch {}
    setNow(Date.now());
  }, []);

  const refreshDiag = useCallback(() => {
    try {
      setDiag(JSON.parse(alarm.diagnostics()) as Diagnostics);
    } catch {}
  }, []);

  /** Entrega ao alarme nativo os horários dos próximos 60 dias e as preferências. */
  const apply = useCallback(
    (c: Config) => {
      alarm.setPlan(JSON.stringify(makePlan(c, Date.now())), JSON.stringify(settingsOf(c)));
      refresh();
    },
    [refresh],
  );

  // Carga inicial: horários salvos, permissão de notificação (Android 13+) e primeiro agendamento.
  useEffect(() => {
    let alive = true;
    (async () => {
      let saved: Partial<Config> | null = null;
      try {
        const v = await AsyncStorage.getItem(CONFIG_KEY);
        saved = v ? (JSON.parse(v) as Partial<Config>) : null;
      } catch {}
      if (!alive) return;
      const c = mergeConfig(saved);
      configRef.current = c;
      setConfigState(c);
      if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => {});
      }
      apply(c);
      refreshDiag();
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [apply, refreshDiag]);

  // Ao voltar para o app: reagenda (renova a janela de 60 dias) e relê o estado e as permissões.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      apply(configRef.current);
      refreshDiag();
    });
    const change = alarm.addListener('onChange', refresh);
    const tick = setInterval(refresh, 15_000);
    return () => {
      sub.remove();
      change.remove();
      clearInterval(tick);
    };
  }, [apply, refresh, refreshDiag]);

  const setConfig = useCallback(
    (update: (c: Config) => Config) => {
      const next = update(configRef.current);
      configRef.current = next;
      setConfigState(next);
      AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(next)).catch(() => {});
      apply(next);
    },
    [apply],
  );

  const todayKeys = useMemo(() => eventsOn(config, new Date(now)).map((e) => e.key), [config, now]);
  const todaySkipped = todayKeys.length > 0 && todayKeys.every((k) => state?.results[k]?.s === 'skipped' || state?.results[k]?.s === 'ok');

  const value = useMemo<Ctx>(
    () => ({
      ready,
      config,
      setConfig,
      state,
      now,
      diag,
      refreshDiag,
      confirm: (key) => {
        alarm.confirm(key ?? null);
        refresh();
      },
      snooze: () => {
        alarm.snooze(configRef.current.snoozeMin);
        refresh();
      },
      skipToday: (on) => {
        alarm.skip(
          eventsOn(configRef.current, new Date()).map((e) => e.key),
          on,
        );
        refresh();
      },
      todaySkipped,
      test: () => {
        alarm.test();
        refresh();
      },
      stopRing: () => {
        alarm.stopRing();
        refresh();
      },
      openSettings: (kind) => alarm.openSettings(kind),
    }),
    [ready, config, setConfig, state, now, diag, refreshDiag, refresh, todaySkipped],
  );

  return <PontoContext.Provider value={value}>{children}</PontoContext.Provider>;
}

export function usePonto() {
  const ctx = useContext(PontoContext);
  if (!ctx) throw new Error('usePonto fora do PontoProvider');
  return ctx;
}

export { dateKey };
