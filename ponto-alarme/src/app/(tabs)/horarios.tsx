import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Screen, SwitchRow, TimeRow, divider } from '../../components/ui';
import { usePonto } from '../../lib/ponto';
import { dayIsValid, DAY_NAMES, dur, hm, workedMin, type Day } from '../../lib/schedule';
import { c } from '../../theme';

export default function Schedule() {
  const { config, setConfig } = usePonto();
  const edit = (iso: string, patch: Partial<Day>) =>
    setConfig((cfg) => ({ ...cfg, days: { ...cfg.days, [iso]: { ...cfg.days[iso], ...patch } } }));

  const copyMonday = () =>
    setConfig((cfg) => {
      const monday = cfg.days['1'];
      return { ...cfg, days: { ...cfg.days, '2': { ...monday }, '3': { ...monday }, '4': { ...monday } } };
    });

  return (
    <Screen title="Horários" subtitle="Toque no horário para mudar">
      {DAY_NAMES.map((name, i) => {
        const iso = String(i + 1);
        const day = config.days[iso];
        const valid = dayIsValid(day);
        const hint = !day.on
          ? 'Sem alertas neste dia'
          : valid
            ? `Jornada de ${dur(workedMin(day))}${day.meal ? ` · refeição de ${dur(day.mealIn - day.mealOut)}` : ''}`
            : day.meal
              ? 'Confira a ordem: entrada, saída e retorno da refeição, saída'
              : 'A saída precisa ser depois da entrada';
        return (
          <Card key={iso}>
            <SwitchRow title={name} text={hint} value={day.on} onChange={(on) => edit(iso, { on })} />
            {day.on ? (
              <View style={{ gap: 4 }}>
                <View style={divider} />
                <TimeRow title="Entrada" value={day.in} onChange={(v) => edit(iso, { in: v })} invalid={!valid} />
                {day.meal ? (
                  <>
                    <TimeRow title="Saída para refeição" value={day.mealOut} onChange={(v) => edit(iso, { mealOut: v })} invalid={!valid} />
                    <TimeRow title="Retorno da refeição" value={day.mealIn} onChange={(v) => edit(iso, { mealIn: v })} invalid={!valid} />
                  </>
                ) : null}
                <TimeRow title="Saída" value={day.out} onChange={(v) => edit(iso, { out: v })} invalid={!valid} />
                <View style={divider} />
                <SwitchRow
                  title="Intervalo de refeição"
                  text={day.meal ? 'Com alarme na saída e no retorno' : 'Ligue para bater a saída e o retorno da refeição'}
                  value={day.meal}
                  onChange={(meal) => edit(iso, { meal })}
                />
              </View>
            ) : null}
            {iso === '1' && day.on ? <Button title="Copiar para terça, quarta e quinta" icon="copy-outline" variant="ghost" onPress={copyMonday} /> : null}
          </Card>
        );
      })}
      <Text style={s.note}>
        As mudanças valem na hora. O alarme toca no horário exato e insiste até você confirmar. Padrão: {hm(config.days['1'].in)} às {hm(config.days['1'].out)} de segunda a quinta e até {hm(config.days['5'].out)} na sexta.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  note: { fontSize: 12, color: c.muted, textAlign: 'center', lineHeight: 17, paddingHorizontal: 12 },
});
