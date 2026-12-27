import { router } from 'expo-router';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Ionicons } from '../components/ui';
import { usePonto } from '../lib/ponto';
import { hm, KIND_LABEL } from '../lib/schedule';
import { c, mono } from '../theme';

/** Tela cheia do alarme: abre sozinha sobre o bloqueio quando chega a hora do ponto. */
export default function AlarmScreen() {
  const { state, config, now, confirm, snooze, stopRing } = usePonto();
  const p = state?.pending;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const time = new Date(now).toTimeString().slice(0, 5);

  const done = () => {
    if (p) confirm(p.key);
    else stopRing();
    close();
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={s.top}>
        <Ionicons name="alarm" size={56} color={c.amber} />
        <Text style={s.clock}>{time}</Text>
        {p ? (
          <>
            <Text style={s.title}>Hora de bater o ponto</Text>
            <Text style={s.kind}>
              {KIND_LABEL[p.kind]} · <Text style={mono}>{hm(new Date(p.due).getHours() * 60 + new Date(p.due).getMinutes())}</Text>
            </Text>
            {p.attempt > 1 ? <Text style={s.muted}>Lembrete {p.attempt} de {config.maxRepeats}</Text> : null}
          </>
        ) : (
          <>
            <Text style={s.title}>Alarme do ponto</Text>
            <Text style={s.muted}>Nada pendente agora.</Text>
          </>
        )}
      </View>

      <View style={s.actions}>
        <Button title={p ? 'Já bati o ponto' : 'Parar o alarme'} icon="checkmark-circle-outline" onPress={done} style={s.big} />
        {p ? (
          <Button
            title={`Adiar ${config.snoozeMin} min`}
            icon="moon-outline"
            variant="secondary"
            onPress={() => {
              snooze();
              close();
            }}
          />
        ) : null}
        {config.punchUrl ? <Button title="Abrir o ponto" icon="open-outline" variant="ghost" onPress={() => Linking.openURL(config.punchUrl)} /> : null}
        <Button title="Fechar" variant="ghost" onPress={close} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg, justifyContent: 'space-between', padding: 24 },
  top: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  clock: { fontSize: 72, fontWeight: '700', color: c.text, letterSpacing: 2 },
  title: { fontSize: 22, fontWeight: '700', color: c.amber, textAlign: 'center', marginTop: 6 },
  kind: { fontSize: 28, fontWeight: '700', color: c.text, textAlign: 'center' },
  muted: { fontSize: 15, color: c.muted, textAlign: 'center' },
  actions: { gap: 10 },
  big: { minHeight: 64 },
});
