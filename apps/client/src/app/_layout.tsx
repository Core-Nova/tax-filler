import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { SourceSerif4_700Bold } from '@expo-google-fonts/source-serif-4';
import { Stack, useRootNavigationState, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Providers, useUpdateRequired } from '../providers';

/** Sends the person to the update screen as soon as the BFF says this version is too old (426). */
function UpdateGate() {
  const required = useUpdateRequired();
  const router = useRouter();
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (required && ready) router.replace('/update-app');
  }, [required, ready, router]);
  return null;
}

export default function RootLayout() {
  // Inter and Source Serif 4 (headings only) carry Cyrillic; nothing renders until they are
  // ready, so text never reflows.
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SourceSerif4_700Bold,
  });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <Providers>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false, gestureEnabled: true }} />
        <UpdateGate />
      </Providers>
    </SafeAreaProvider>
  );
}
