// Horários de ponto e o "plano": a lista de horários dos próximos dias que o app entrega ao alarme nativo.
// O nativo (modules/ponto-alarm) só agenda e toca a partir dessa lista; quem decide os horários é este arquivo.

/**
 * Um dia de trabalho. Horários em minutos desde 00:00.
 * Com `meal` ligado o dia tem quatro pontos: entrada, saída para a refeição, retorno e saída.
 */
export type Day = { on: boolean; in: number; out: number; meal: boolean; mealOut: number; mealIn: number };

/** Os quatro pontos possíveis de um dia. */
export type Kind = 'in' | 'mealOut' | 'mealIn' | 'out';

export type Config = {
  /** "1" (segunda) … "7" (domingo) */
  days: Record<string, Day>;
  /** minutos antes do horário para um aviso discreto; 0 = desligado */
  leadMin: number;
  /** de quantos em quantos minutos o alarme volta a tocar enquanto o ponto não é confirmado */
  snoozeMin: number;
  /** quantas vezes o alarme toca no total antes de dar o horário como perdido */
  maxRepeats: number;
  /** quanto tempo cada toque dura */
  ringSec: number;
  /** volume mínimo do alarme (0 = não mexer no volume) */
  minVolume: number;
  vibrate: boolean;
  /** link opcional do sistema de ponto, aberto pelo botão "Abrir o ponto" */
  punchUrl: string;
};

export const DAY_NAMES = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

export const hm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const at = (h: number, m: number) => h * 60 + m;

/** Seg–Qui 08:12–17:45, sexta 08:12–17:00, fim de semana desligado. Refeição desligada (12:00–13:00 quando ligar). */
export function defaultConfig(): Config {
  const meal = { meal: false, mealOut: at(12, 0), mealIn: at(13, 0) };
  const week = { on: true, in: at(8, 12), out: at(17, 45), ...meal };
  return {
    days: {
      '1': { ...week },
      '2': { ...week },
      '3': { ...week },
      '4': { ...week },
      '5': { on: true, in: at(8, 12), out: at(17, 0), ...meal },
      '6': { on: false, in: at(8, 12), out: at(17, 45), ...meal },
      '7': { on: false, in: at(8, 12), out: at(17, 45), ...meal },
    },
    leadMin: 5,
    snoozeMin: 5,
    maxRepeats: 6,
    ringSec: 60,
    minVolume: 80,
    vibrate: true,
    punchUrl: '',
  };
}

/** Une o que foi salvo com os padrões (versões novas podem ter campos novos). */
export function mergeConfig(saved: Partial<Config> | null): Config {
  const base = defaultConfig();
  if (!saved) return base;
  const days = { ...base.days };
  for (const k of Object.keys(days)) if (saved.days?.[k]) days[k] = { ...days[k], ...saved.days[k] };
  return { ...base, ...saved, days };
}

/** Os horários do dia só fazem sentido em ordem: entrada, saída e retorno da refeição (se houver) e saída. */
export const dayIsValid = (d: Day) => (d.meal ? d.in < d.mealOut && d.mealOut < d.mealIn && d.mealIn < d.out : d.out > d.in);

/** Horário (minutos) de cada ponto do dia. */
export const minOf = (d: Day, kind: Kind) => ({ in: d.in, mealOut: d.mealOut, mealIn: d.mealIn, out: d.out })[kind];

/** Quanto tempo de trabalho o dia tem (sem a refeição). */
export const workedMin = (d: Day) => d.out - d.in - (d.meal ? d.mealIn - d.mealOut : 0);

export type PlanEvent = { key: string; kind: Kind; y: number; m: number; d: number; min: number };

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 2026-12-18 (data local). */
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/** 1 = segunda … 7 = domingo. */
export const isoDay = (date: Date) => ((date.getDay() + 6) % 7) + 1;

/** Instante do horário, no fuso atual. */
export const dueOf = (e: Pick<PlanEvent, 'y' | 'm' | 'd' | 'min'>) => new Date(e.y, e.m - 1, e.d, Math.floor(e.min / 60), e.min % 60, 0, 0).getTime();

/** Os horários de um dia: dois, ou quatro com refeição (vazio se o dia está desligado ou inválido). */
export function eventsOn(config: Config, date: Date): PlanEvent[] {
  const day = config.days[String(isoDay(date))];
  if (!day?.on || !dayIsValid(day)) return [];
  const base = { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
  const k = dateKey(date);
  const list: PlanEvent[] = [{ key: `${k}|in`, kind: 'in', ...base, min: day.in }];
  if (day.meal) {
    list.push({ key: `${k}|mealOut`, kind: 'mealOut', ...base, min: day.mealOut });
    list.push({ key: `${k}|mealIn`, kind: 'mealIn', ...base, min: day.mealIn });
  }
  list.push({ key: `${k}|out`, kind: 'out', ...base, min: day.out });
  return list;
}

/** Janela em que um horário que passou (celular desligado) ainda dispara; igual à do nativo. */
export const CATCHUP_MIN = 30;

/**
 * Horários dos próximos `horizon` dias. Entram os que ainda não passaram (e os que passaram há menos de
 * 30 min, para o nativo alertar logo se o celular estava desligado).
 */
export function makePlan(config: Config, now: number, horizon = 60): PlanEvent[] {
  const out: PlanEvent[] = [];
  for (let i = 0; i <= horizon; i++) {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + i);
    for (const e of eventsOn(config, date)) if (dueOf(e) >= now - CATCHUP_MIN * 60_000) out.push(e);
  }
  return out;
}

// --- Estado vindo do nativo ---

export type Pending = { key: string; kind: Kind; due: number; attempt: number; nextRing: number };
/** `min`: horário previsto (minutos desde 00:00) quando o resultado foi registrado. */
export type Result = { s: 'ok' | 'missed' | 'skipped'; at: number; min?: number };
export type NativeState = { now: number; pending: Pending | null; results: Record<string, Result> };

/** none: já passou e o app não registrou nada (por exemplo, antes de instalar). "Perdido" só vem do alarme nativo. */
export type Status = 'wait' | 'pending' | 'ok' | 'missed' | 'skipped' | 'none';

export function statusOf(e: PlanEvent, state: NativeState | null, now: number): Status {
  const r = state?.results[e.key];
  if (r) return r.s;
  if (state?.pending?.key === e.key) return 'pending';
  return dueOf(e) > now ? 'wait' : 'none';
}

/** O que vem a seguir: o alerta em andamento ou o próximo horário ainda sem resultado. */
export function nextEvent(config: Config, state: NativeState | null, now: number): { event: PlanEvent; pending: boolean } | null {
  const plan = makePlan(config, now, 14);
  const p = state?.pending;
  if (p) {
    const ev = plan.find((e) => e.key === p.key);
    if (ev) return { event: ev, pending: true };
  }
  const ev = plan.find((e) => !state?.results[e.key] && dueOf(e) > now);
  return ev ? { event: ev, pending: false } : null;
}

export const KIND_LABEL: Record<Kind, string> = {
  in: 'Entrada',
  mealOut: 'Saída para refeição',
  mealIn: 'Retorno da refeição',
  out: 'Saída',
};

/** Ícone (Ionicons) de cada ponto. */
export const KIND_ICON = {
  in: 'log-in-outline',
  mealOut: 'restaurant-outline',
  mealIn: 'restaurant',
  out: 'log-out-outline',
} as const;

/** Ordem de um ponto dentro do dia (para ordenar listas). */
export const KIND_ORDER: Record<Kind, number> = { in: 0, mealOut: 1, mealIn: 2, out: 3 };

/** Tempo junto e sem espaço entre número e unidade: "14h e 33min", "45min", "2h", "1d e 5h". */
export function dur(totalMin: number) {
  const min = Math.max(0, Math.round(totalMin));
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h}h e ${m}min` : `${h}h`;
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return hh ? `${d}d e ${hh}h` : `${d}d`;
}

/** "em 14h e 33min", "em 45min", "agora". */
export function untilLabel(ms: number) {
  const min = Math.max(0, Math.round(ms / 60_000));
  return min < 1 ? 'agora' : `em ${dur(min)}`;
}

/** "hoje", "amanhã" ou o dia da semana. */
export function dayLabel(due: number, now: number) {
  const a = new Date(due);
  const b = new Date(now);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(a) - start(b)) / 86_400_000);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  return DAY_NAMES[isoDay(a) - 1].toLowerCase();
}

/** Mapa das preferências que o nativo precisa. */
export const settingsOf = (c: Config) => ({
  leadMin: c.leadMin,
  snoozeMin: c.snoozeMin,
  maxRepeats: c.maxRepeats,
  ringSec: c.ringSec,
  minVolume: c.minVolume,
  vibrate: c.vibrate,
  punchUrl: c.punchUrl,
});
