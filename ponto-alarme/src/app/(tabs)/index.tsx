import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Ionicons, Pill, Screen, divider } from '../../components/ui';
import { usePonto, problemsOf } from '../../lib/ponto';
import { dayLabel, dueOf, eventsOn, hm, KIND_ICON, KIND_LABEL, nextEvent, statusOf, untilLabel, type Status } from '../../lib/schedule';
import { c, mono, radius } from '../../theme';

const STATUS: Record<Status, { label: string; tone: 'green' | 'amber' | 'red' | 'gray' }> = {
  wait: { label: 'Aguardando', tone: 'gray' },
  pending: { label: 'Falta bater', tone: 'amber' },
  ok: { label: 'Confirmado', tone: 'green' },
  missed: { label: 'Perdido', tone: 'red' },
  skipped: { label: 'Pulado', tone: 'gray' },
  none: { label: 'Sem registro', tone: 'gray' },
};

export default function Today() {
  const { config, state, now, diag, confirm, skipToday, todaySkipped, test } = usePonto();
  const next = nextEvent(config, state, now);
  const today = eventsOn(config, new Date(now));
  const problems = problemsOf(diag).length;
  const pendingNow = next?.pending ?? false;

  return (
    <Screen title="Ponto Alarme" subtitle="Nunca mais esqueça de bater o ponto">
      {problems > 0 ? (
        <Pressable onPress={() => router.navigate('/ajustes')} accessibilityRole="button" style={s.warn}>
          <Ionicons name="warning-outline" size={20} color={c.amber} />
          <Text style={s.warnText}>
            {problems === 1 ? 'Falta 1 permissão' : `Faltam ${problems} permissões`} para o alarme tocar com segurança. Toque para ver.
          </Text>
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      ) : null}

      {next ? (
        <View style={[s.hero, pendingNow && s.heroPending]}>
          <Text style={[s.heroLabel, pendingNow && { color: c.onAmber }]}>{pendingNow ? 'Bata o ponto agora' : 'Próximo ponto'}</Text>
          <Text style={[s.heroKind, pendingNow && { color: c.onAmber }, { textAlign: 'center' }]}>{KIND_LABEL[next.event.kind]}</Text>
          <Text style={[s.heroTime, mono, pendingNow && { color: c.onAmber }]}>{hm(next.event.min)}</Text>
          <Text style={[s.heroWhen, pendingNow && { color: c.onAmber }]}>
            {dayLabel(dueOf(next.event), now)} · {untilLabel(dueOf(next.event) - now)}
          </Text>
          {pendingNow ? (
            <Button title="Já bati o ponto" icon="checkmark-circle-outline" variant="secondary" onPress={() => confirm(next.event.key)} style={{ alignSelf: 'stretch', marginTop: 10 }} />
          ) : null}
        </View>
      ) : (
        <View style={s.hero}>
          <Ionicons name="calendar-clear-outline" size={34} color={c.muted} />
          <Text style={s.heroWhen}>Nenhum horário ativo. Ligue algum dia em Horários.</Text>
          <Button title="Abrir horários" icon="calendar-outline" variant="secondary" onPress={() => router.navigate('/horarios')} />
        </View>
      )}

      {next && !pendingNow && dayLabel(dueOf(next.event), now) === 'hoje' ? (
        <Button title="Já bati o ponto (antes da hora)" icon="checkmark-outline" variant="ghost" onPress={() => confirm(next.event.key)} />
      ) : null}

      <Card title="Hoje">
        {today.length === 0 ? (
          <Text style={s.empty}>Hoje não tem horário de ponto.</Text>
        ) : (
          today.map((e, i) => {
            const st = STATUS[statusOf(e, state, now)];
            const r = state?.results[e.key];
            return (
              <View key={e.key}>
                {i > 0 ? <View style={divider} /> : null}
                <View style={s.row}>
                  <Ionicons name={KIND_ICON[e.kind]} size={22} color={c.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>
                      {KIND_LABEL[e.kind]} <Text style={mono}>{hm(e.min)}</Text>
                    </Text>
                    {r?.s === 'ok' ? <Text style={s.rowText}>Confirmado às {new Date(r.at).toTimeString().slice(0, 5)}</Text> : null}
                  </View>
                  <Pill label={st.label} tone={st.tone} />
                </View>
              </View>
            );
          })
        )}
      </Card>

      {today.length > 0 ? (
        <Button
          title={todaySkipped ? 'Reativar os alertas de hoje' : 'Hoje não (pular os alertas de hoje)'}
          icon={todaySkipped ? 'notifications-outline' : 'notifications-off-outline'}
          variant="secondary"
          onPress={() => skipToday(!todaySkipped)}
        />
      ) : null}

      {config.punchUrl ? <Button title="Abrir o ponto" icon="open-outline" variant="secondary" onPress={() => Linking.openURL(config.punchUrl)} /> : null}
      <Button title="Testar o alarme agora" icon="volume-high-outline" variant="ghost" onPress={test} />
    </Screen>
  );
}

const s = StyleSheet.create({
  warn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.amberBg, borderRadius: radius.m, padding: 12 },
  warnText: { flex: 1, fontSize: 13, color: c.text, lineHeight: 18 },
  hero: { backgroundColor: c.surface, borderRadius: radius.l, padding: 20, alignItems: 'center', gap: 4 },
  heroPending: { backgroundColor: c.amber },
  heroLabel: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 1 },
  heroKind: { fontSize: 22, fontWeight: '700', color: c.text, marginTop: 4 },
  heroTime: { fontSize: 64, fontWeight: '700', color: c.text, letterSpacing: 1 },
  heroWhen: { fontSize: 15, color: c.muted, textAlign: 'center' },
  empty: { fontSize: 13, color: c.muted, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowTitle: { fontSize: 16, fontWeight: '600', color: c.text },
  rowText: { fontSize: 12, color: c.muted, marginTop: 1 },
});
