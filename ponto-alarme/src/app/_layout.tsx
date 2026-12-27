import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PontoProvider, usePonto } from '../lib/ponto';
import { c } from '../theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, []);
  return (
    <SafeAreaProvider>
      <PontoProvider>
        <StatusBar style="light" />
        <Navigator />
      </PontoProvider>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { ready } = usePonto();
  if (ready) SplashScreen.hide();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="alarm" options={{ animation: 'fade' }} />
    </Stack>
  );
}
