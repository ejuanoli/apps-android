import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

/** Alarme do ponto feito em código nativo (só Android). Null na web. */
export type PontoAlarmNative = {
  setPlan(plan: string, settings: string): void;
  getState(): string;
  confirm(key: string | null): void;
  snooze(minutes: number): void;
  skip(keys: string[], on: boolean): void;
  test(): void;
  stopRing(): void;
  diagnostics(): string;
  openSettings(kind: string): void;
  /** Baixa o APK de uma release do repositório . Confere se é este app e se é mais novo. */
  downloadUpdate(url: string, version: string): Promise<void>;
  /** 'started' abre o instalador; 'permission' abre a tela para permitir instalar deste app. */
  installUpdate(): string;
  addListener(event: 'onChange', fn: (e: { reason: string }) => void): EventSubscription;
  addListener(event: 'onUpdateProgress', fn: (e: { done: number; total: number }) => void): EventSubscription;
};

export default requireOptionalNativeModule<PontoAlarmNative>('PontoAlarm');
