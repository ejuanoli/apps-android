import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { checkUpdate, downloadUpdate, installUpdate, APP_VERSION, type UpdateInfo } from '../lib/update';
import { c, radius } from '../theme';
import { Button, Card } from './ui';

type Phase = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'permission' | 'error';

const mb = (bytes: number) => `${(bytes / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

/** Cartão de atualização pelo GitHub (Ajustes). */
export function UpdateCard() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState('');

  const check = async () => {
    setPhase('checking');
    setError('');
    try {
      const found = await checkUpdate();
      setInfo(found);
      setPhase(found ? 'available' : 'latest');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível verificar.');
      setPhase('error');
    }
  };

  const install = () => {
    const r = installUpdate();
    setPhase(r === 'permission' ? 'permission' : r === 'missing' ? 'error' : 'ready');
    if (r === 'missing') setError('O arquivo da atualização não está mais no aparelho. Baixe de novo.');
  };

  const download = async () => {
    if (!info) return;
    setPhase('downloading');
    setProgress({ done: 0, total: info.size });
    try {
      await downloadUpdate(info, (done, total) => setProgress({ done, total: total || info.size }));
      install();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'O download falhou.');
      setPhase('error');
    }
  };

  const pct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <Card title="Atualização do app">
      {phase === 'available' || phase === 'downloading' || phase === 'ready' || phase === 'permission' ? (
        <View style={s.box}>
          <Text style={s.title}>Nova versão {info?.version}</Text>
          <Text style={s.muted}>
            Você está na {APP_VERSION}
            {info?.size ? ` · ${mb(info.size)}` : ''}
          </Text>
          {info?.notes ? <Text style={s.notes}>{info.notes.slice(0, 700)}</Text> : null}
          {phase === 'downloading' ? (
            <View style={{ gap: 6 }}>
              <View style={s.track}>
                <View style={[s.fill, { width: `${pct}%` }]} />
              </View>
              <Text style={s.muted}>
                Baixando… {mb(progress.done)} de {mb(progress.total)}
              </Text>
            </View>
          ) : null}
          {phase === 'permission' ? <Text style={s.muted}>Permita que o Ponto Alarme instale atualizações, volte para o app e toque em instalar.</Text> : null}
          {phase === 'ready' ? <Text style={s.muted}>Confirme a instalação na tela do Android.</Text> : null}
          {phase === 'available' ? <Button title="Baixar e instalar" icon="download-outline" onPress={download} /> : null}
          {phase === 'permission' || phase === 'ready' ? (
            <Button title={phase === 'ready' ? 'Abrir o instalador de novo' : 'Já permiti, instalar'} icon="checkmark-circle-outline" onPress={install} />
          ) : null}
        </View>
      ) : (
        <>
          <Text style={s.muted}>
            {phase === 'checking'
              ? 'Procurando atualização…'
              : phase === 'latest'
                ? `Você está na versão mais recente (${APP_VERSION}).`
                : phase === 'error'
                  ? error
                  : `Versão instalada: ${APP_VERSION}. A atualização vem do GitHub e só é instalada se for assinada com a mesma chave deste app.`}
          </Text>
          <Button title="Verificar atualizações" icon="refresh-outline" variant="secondary" disabled={phase === 'checking'} onPress={check} />
        </>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  box: { gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: c.text },
  muted: { fontSize: 12, color: c.muted, lineHeight: 17 },
  notes: { fontSize: 12, color: c.text, lineHeight: 17, backgroundColor: c.surfaceAlt, borderRadius: radius.s, padding: 10 },
  track: { height: 8, borderRadius: 4, backgroundColor: c.surfaceAlt, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: c.amber },
});
