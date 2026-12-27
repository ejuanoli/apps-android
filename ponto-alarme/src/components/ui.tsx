import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hm } from '../lib/schedule';
import { c, mono, radius } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons };

/**
 * Tela com título centralizado e rolagem.
 * Com o teclado aberto, o conteúdo ganha folga no fim (do tamanho do teclado) e rola o suficiente para o campo que está
 * sendo digitado ficar visível acima do teclado, em vez de escondido atrás dele (o app usa tela de ponta a ponta, em que
 * o Android não encolhe a janela sozinho).
 */
export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const height = e.endCoordinates?.height ?? 0;
      setKb(height);
      setTimeout(() => {
        const input = TextInput.State.currentlyFocusedInput?.();
        if (!input) return;
        input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
          const keyboardTop = e.endCoordinates?.screenY || Dimensions.get('window').height - height;
          const overflow = y + h + 24 - keyboardTop;
          if (overflow > 0) scroll.current?.scrollTo({ y: offset.current + overflow, animated: true });
        });
      }, 140);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView
        ref={scroll}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        contentContainerStyle={[s.screenContent, kb > 0 && { paddingBottom: 32 + kb }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={s.head}>
          <Text style={s.title}>{title}</Text>
          {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Button({
  title,
  icon,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const v = {
    primary: { bg: c.amber, fg: c.onAmber },
    secondary: { bg: c.surfaceAlt, fg: c.text },
    danger: { bg: c.redBg, fg: c.red },
    ghost: { bg: 'transparent', fg: c.muted },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [s.btn, { backgroundColor: v.bg }, disabled && { opacity: 0.5 }, pressed && { opacity: 0.8 }, style]}
    >
      {icon ? <Ionicons name={icon} size={19} color={v.fg} /> : null}
      <Text style={[s.btnText, { color: v.fg }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Card({ title, children, style }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.card, style]}>
      {title ? <Text style={s.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

/** Opções de escolha única em linha (rola na horizontal se não couber). */
export function Chips<K extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[s.chip, active && s.chipActive]}
          >
            <Text style={[s.chipText, active && s.chipTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SwitchRow({ title, text, value, onChange }: { title: string; text?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{title}</Text>
        {text ? <Text style={s.rowText}>{text}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.amber, false: c.line }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
        {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : {})}
      />
    </View>
  );
}

/** Horário (HH:MM) que abre o relógio do sistema para escolher. */
export function TimeRow({ title, value, onChange, invalid }: { title: string; value: number; onChange: (minutes: number) => void; invalid?: boolean }) {
  const open = () => {
    if (Platform.OS !== 'android') return;
    DateTimePickerAndroid.open({
      value: new Date(2000, 0, 1, Math.floor(value / 60), value % 60),
      mode: 'time',
      is24Hour: true,
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange(d.getHours() * 60 + d.getMinutes());
      },
    });
  };
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${title}: ${hm(value)}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      <Text style={[s.rowTitle, { flex: 1 }]}>{title}</Text>
      <View style={[s.timeChip, invalid && { backgroundColor: c.redBg }]}>
        <Ionicons name="time-outline" size={16} color={invalid ? c.red : c.muted} />
        <Text style={[s.timeText, mono, invalid && { color: c.red }]}>{hm(value)}</Text>
      </View>
    </Pressable>
  );
}

export function Pill({ label, tone }: { label: string; tone: 'green' | 'amber' | 'red' | 'gray' }) {
  const t = { green: [c.greenBg, c.green], amber: [c.amberBg, c.amber], red: [c.redBg, c.red], gray: [c.surfaceAlt, c.muted] }[tone];
  return (
    <View style={[s.pill, { backgroundColor: t[0] }]}>
      <Text style={[s.pillText, { color: t[1] }]}>{label}</Text>
    </View>
  );
}

export const divider = StyleSheet.create({ line: { height: 1, backgroundColor: c.line } }).line;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  screenContent: { padding: 16, paddingBottom: 32, gap: 12 },
  head: { alignItems: 'center', gap: 2, paddingVertical: 6 },
  title: { fontSize: 24, fontWeight: '700', color: c.text, textAlign: 'center' },
  subtitle: { fontSize: 13, color: c.muted, textAlign: 'center' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, paddingHorizontal: 18, borderRadius: 999 },
  btnText: { fontSize: 15, fontWeight: '700' },
  card: { backgroundColor: c.surface, borderRadius: radius.m, padding: 14, gap: 10 },
  cardTitle: { fontSize: 12, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.8, textAlign: 'center' },
  chips: { gap: 8, paddingHorizontal: 2 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: c.surfaceAlt },
  chipActive: { backgroundColor: c.text },
  chipText: { fontSize: 13, fontWeight: '600', color: c.muted },
  chipTextActive: { color: c.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: c.text },
  rowText: { fontSize: 12, color: c.muted, lineHeight: 17, marginTop: 1 },
  timeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surfaceAlt, borderRadius: radius.s, paddingHorizontal: 12, paddingVertical: 7 },
  timeText: { fontSize: 16, fontWeight: '700', color: c.text },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
});
