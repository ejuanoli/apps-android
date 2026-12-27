import { StyleSheet, Text, View } from 'react-native';

import { Card, Ionicons, Pill, Screen, divider } from '../../components/ui';
import { usePonto } from '../../lib/ponto';
import { DAY_NAMES, dur, hm, isoDay, KIND_ICON, KIND_LABEL, KIND_ORDER, minOf, type Kind } from '../../lib/schedule';
import { c, mono } from '../../theme';

type Row = { key: string; date: string; kind: Kind; due: number; status: 'ok' | 'missed' | 'skipped'; at: number };

const TONE = { ok: 'green', missed: 'red', skipped: 'gray' } as const;
const LABEL = { ok: 'Confirmado', missed: 'Perdido', skipped: 'Pulado' } as const;

/** "qui 17/12" */
function dayTitle(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAY_NAMES[isoDay(dt) - 1].slice(0, 3).toLowerCase()} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

export default function History() {
  const { state, config } = usePonto();

  const rows: Row[] = Object.entries(state?.results ?? {}).map(([key, r]) => {
    const [date, kind] = key.split('|');
    const [y, m, d] = date.split('-').map(Number);
    const day = config.days[String(isoDay(new Date(y, m - 1, d)))];
    const min = r.min ?? minOf(day, kind as Kind);
    return { key, date, kind: kind as Kind, due: min, status: r.s, at: r.at };
  });
  const days = [...new Set(rows.map((r) => r.date))].sort().reverse();
  const ok = rows.filter((r) => r.status === 'ok').length;
  const missed = rows.filter((r) => r.status === 'missed').length;

  return (
    <Screen title="Histórico" subtitle="Registros deste aparelho (últimos 60 dias)">
      <View style={s.summary}>
        <View style={s.cell}>
          <Text style={[s.num, mono, { color: c.green }]}>{ok}</Text>
          <Text style={s.label}>Confirmados</Text>
        </View>
        <View style={s.cell}>
          <Text style={[s.num, mono, { color: missed ? c.red : c.muted }]}>{missed}</Text>
          <Text style={s.label}>Perdidos</Text>
        </View>
      </View>

      {days.length === 0 ? (
        <Card>
          <Ionicons name="time-outline" size={32} color={c.muted} style={{ alignSelf: 'center' }} />
          <Text style={s.empty}>Os pontos que você confirmar aparecem aqui.</Text>
        </Card>
      ) : (
        days.map((date) => (
          <Card key={date} title={dayTitle(date)}>
            {rows
              .filter((r) => r.date === date)
              .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
              .map((r, i) => {
                const confirmedAt = new Date(r.at);
                const late = r.status === 'ok' ? Math.round((confirmedAt.getHours() * 60 + confirmedAt.getMinutes() - r.due)) : 0;
                return (
                  <View key={r.key}>
                    {i > 0 ? <View style={divider} /> : null}
                    <View style={s.row}>
                      <Ionicons name={KIND_ICON[r.kind]} size={22} color={c.muted} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.rowTitle}>
                          {KIND_LABEL[r.kind]} <Text style={mono}>{hm(r.due)}</Text>
                        </Text>
                        {r.status === 'ok' ? (
                          <Text style={s.rowText}>
                            Confirmado às {confirmedAt.toTimeString().slice(0, 5)}
                            {late > 0 ? ` (${dur(late)} depois)` : ''}
                          </Text>
                        ) : null}
                      </View>
                      <Pill label={LABEL[r.status]} tone={TONE[r.status]} />
                    </View>
                  </View>
                );
              })}
          </Card>
        ))
      )}
      <Text style={s.note}>“Confirmado” é o botão “Já bati o ponto”. O app lembra você, mas não bate o ponto por você.</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', backgroundColor: c.surface, borderRadius: 14, paddingVertical: 14 },
  cell: { flex: 1, alignItems: 'center', gap: 2 },
  num: { fontSize: 30, fontWeight: '700' },
  label: { fontSize: 12, color: c.muted, fontWeight: '600' },
  empty: { fontSize: 13, color: c.muted, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: c.text },
  rowText: { fontSize: 12, color: c.muted, marginTop: 1 },
  note: { fontSize: 12, color: c.muted, textAlign: 'center', lineHeight: 17, paddingHorizontal: 12 },
});
