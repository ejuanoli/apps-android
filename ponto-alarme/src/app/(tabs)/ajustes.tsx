import { useCallback, useEffect } from 'react';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { Button, Card, Chips, Ionicons, Screen, SwitchRow, divider, type IconName } from '../../components/ui';
import { usePonto, type Diagnostics } from '../../lib/ponto';
import { UpdateCard } from '../../components/update';
import { APP_VERSION, PRIVACY_URL, SELF_UPDATE } from '../../lib/update';
import { c, radius } from '../../theme';

type Check = { key: string; icon: IconName; title: string; ok: boolean; text: string; action?: { label: string; kind: string }; /** não dá para o app verificar: só orientação */ info?: boolean };

/** Itens de permissão e ajuste que decidem se o alarme toca de verdade. */
function checks(d: Diagnostics): Check[] {
  const list: Check[] = [
    {
      key: 'notifications',
      icon: 'notifications-outline',
      title: 'Notificações',
      ok: d.notifications,
      text: d.notifications ? 'Liberadas.' : 'Estão bloqueadas: sem elas o alarme não aparece. Libere e deixe o canal “Alarme do ponto” ligado.',
      action: { label: 'Abrir', kind: 'notifications' },
    },
    {
      key: 'fullscreen',
      icon: 'phone-portrait-outline',
      title: 'Tela cheia sobre o bloqueio',
      ok: d.fullScreen,
      text: d.fullScreen ? 'Liberada: o alarme abre sozinho com a tela bloqueada.' : 'Sem isso o alarme só aparece como notificação com a tela bloqueada.',
      action: { label: 'Abrir', kind: 'fullscreen' },
    },
    {
      key: 'battery',
      icon: 'battery-charging-outline',
      title: 'Sem restrição de bateria',
      ok: d.battery,
      text: d.battery ? 'O app não é pausado pela economia de bateria.' : 'Permita “sem restrições” para o sistema não adiar o alarme.',
      action: { label: 'Permitir', kind: 'battery' },
    },
    {
      key: 'dnd',
      icon: 'moon-outline',
      title: 'Não perturbe',
      ok: d.dndFilter !== 3,
      text:
        d.dndFilter === 3
          ? 'Está em “silêncio total”, que bloqueia até alarmes. Mude para “só alarmes” ou libere o app abaixo.'
          : d.dndAccess
            ? 'O app pode passar por cima do Não perturbe.'
            : 'Alarmes passam normalmente. Opcional: dar acesso para passar por cima de qualquer modo.',
      action: { label: 'Abrir', kind: 'dnd' },
    },
  ];
  if (['xiaomi', 'redmi', 'poco', 'huawei', 'honor', 'oppo', 'realme', 'vivo', 'oneplus', 'samsung'].includes(d.manufacturer)) {
    list.push({
      key: 'autostart',
      icon: 'rocket-outline',
      title: 'Início automático',
      ok: true,
      info: true,
      text:
        d.manufacturer === 'samsung'
          ? 'Em Bateria > Limites de uso em segundo plano, tire o Ponto Alarme da lista de apps em suspensão.'
          : 'Neste celular o sistema costuma impedir apps de acordarem sozinhos. Ative o início automático e deixe a bateria “sem restrições”.',
      action: { label: 'Abrir', kind: d.manufacturer === 'xiaomi' || d.manufacturer === 'redmi' || d.manufacturer === 'poco' ? 'autostart' : 'app' },
    });
  }
  return list;
}

export default function Settings() {
  const { config, setConfig, diag, refreshDiag, openSettings, test } = usePonto();
  useFocusEffect(useCallback(() => refreshDiag(), [refreshDiag]));
  useEffect(() => {
    const id = setInterval(refreshDiag, 4000);
    return () => clearInterval(id);
  }, [refreshDiag]);

  const set = <K extends keyof typeof config>(key: K, value: (typeof config)[K]) => setConfig((cfg) => ({ ...cfg, [key]: value }));

  return (
    <Screen title="Ajustes" subtitle="Alarme e permissões">
      <Card title="Permissões do alarme">
        {diag ? (
          checks(diag).map((ck, i) => (
            <View key={ck.key}>
              {i > 0 ? <View style={divider} /> : null}
              <View style={s.check}>
                <Ionicons name={ck.info ? 'information-circle' : ck.ok ? 'checkmark-circle' : 'alert-circle'} size={24} color={ck.info ? c.muted : ck.ok ? c.green : c.amber} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.checkTitle}>{ck.title}</Text>
                  <Text style={s.checkText}>{ck.text}</Text>
                </View>
                {ck.action && (!ck.ok || ck.key === 'dnd' || ck.key === 'autostart') ? (
                  <Button title={ck.action.label} variant="secondary" onPress={() => openSettings(ck.action!.kind)} style={s.small} />
                ) : null}
              </View>
            </View>
          ))
        ) : (
          <Text style={s.checkText}>Lendo as permissões…</Text>
        )}
        <View style={divider} />
        <Text style={s.checkText}>
          O alarme toca pela saída de <Text style={{ fontWeight: '700', color: c.text }}>alarme</Text> do celular, então soa mesmo com o toque no silencioso ou em vibrar
          {diag ? `. Volume do alarme agora: ${diag.alarmVolume} de ${diag.alarmMax}.` : '.'} Só o Não perturbe em “silêncio total” o bloqueia.
        </Text>
        <Button title="Testar o alarme agora" icon="volume-high-outline" onPress={test} />
      </Card>

      <Card title="Quando o alarme toca">
        <Text style={s.label}>Aviso discreto antes do horário</Text>
        <Chips
          value={config.leadMin}
          onChange={(v) => set('leadMin', v)}
          options={[
            { key: 0, label: 'Desligado' },
            { key: 5, label: '5 min' },
            { key: 10, label: '10 min' },
            { key: 15, label: '15 min' },
          ]}
        />
        <View style={divider} />
        <Text style={s.label}>Se eu não confirmar, tocar de novo a cada</Text>
        <Chips
          value={config.snoozeMin}
          onChange={(v) => set('snoozeMin', v)}
          options={[
            { key: 3, label: '3 min' },
            { key: 5, label: '5 min' },
            { key: 10, label: '10 min' },
          ]}
        />
        <Text style={s.label}>Quantas vezes, no total</Text>
        <Chips
          value={config.maxRepeats}
          onChange={(v) => set('maxRepeats', v)}
          options={[
            { key: 3, label: '3 vezes' },
            { key: 6, label: '6 vezes' },
            { key: 10, label: '10 vezes' },
          ]}
        />
        <Text style={s.label}>Duração de cada toque</Text>
        <Chips
          value={config.ringSec}
          onChange={(v) => set('ringSec', v)}
          options={[
            { key: 30, label: '30 s' },
            { key: 60, label: '1 min' },
            { key: 120, label: '2 min' },
          ]}
        />
      </Card>

      <Card title="Som">
        <Text style={s.label}>Volume mínimo do alarme</Text>
        <Chips
          value={config.minVolume}
          onChange={(v) => set('minVolume', v)}
          options={[
            { key: 0, label: 'Não mexer' },
            { key: 60, label: '60%' },
            { key: 80, label: '80%' },
            { key: 100, label: '100%' },
          ]}
        />
        <Text style={s.checkText}>Se o volume do alarme estiver mais baixo, ele sobe só durante o toque e depois volta. O som é o alarme padrão do celular.</Text>
        <View style={divider} />
        <SwitchRow title="Vibrar junto" value={config.vibrate} onChange={(v) => set('vibrate', v)} />
      </Card>

      <Card title="Link do ponto (opcional)">
        <TextInput
          value={config.punchUrl}
          onChangeText={(v) => set('punchUrl', v.trim())}
          placeholder="https://… (site ou app de ponto)"
          placeholderTextColor={c.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={s.input}
        />
        <Text style={s.checkText}>Aparece o botão “Abrir o ponto” na tela de hoje e no alarme.</Text>
      </Card>

      {SELF_UPDATE ? <UpdateCard /> : null}

      <Card title="Sobre">
        <Text style={s.checkText}>
          Ponto Alarme {APP_VERSION}. O app lembra você de bater o ponto e não bate por você. Os horários e o histórico ficam só neste aparelho: nada é enviado a servidores.
        </Text>
        <Button title="Política de privacidade" icon="shield-checkmark-outline" variant="ghost" onPress={() => Linking.openURL(PRIVACY_URL)} />
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  checkTitle: { fontSize: 15, fontWeight: '700', color: c.text },
  checkText: { fontSize: 12, color: c.muted, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '600', color: c.text },
  small: { minHeight: 38, paddingHorizontal: 14 },
  input: { backgroundColor: c.surfaceAlt, borderRadius: radius.m, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: c.text },
});
