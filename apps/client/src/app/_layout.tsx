import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { SourceSerif4_700Bold } from '@expo-google-fonts/source-serif-4';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Providers } from '../providers';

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
        <Stack screenOptions={{ headerShown: false }} />
      </Providers>
    </SafeAreaProvider>
  );
}
