import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Ionicons, type IconName } from '../../components/ui';
import { c } from '../../theme';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Hoje', icon: 'alarm-outline' },
  { name: 'horarios', title: 'Horários', icon: 'calendar-outline' },
  { name: 'historico', title: 'Histórico', icon: 'time-outline' },
  { name: 'ajustes', title: 'Ajustes', icon: 'settings-outline' },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.amber,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line, height: 60 + insets.bottom, paddingBottom: insets.bottom },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{ title: t.title, tabBarIcon: ({ color }) => <Ionicons name={t.icon} size={24} color={color} /> }}
        />
      ))}
    </Tabs>
  );
}
