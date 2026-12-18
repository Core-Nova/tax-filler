import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../providers';

/** Light icons on a dark screen and the other way round, following the chosen scheme and not only the device's. */
export function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

/**
 * The root navigator with the navigation library's own theme set from ours: its screens, cards and bars are
 * painted in our colours (not its white), so no light flash shows while a screen slides in, in nested stacks too.
 */
export function ThemedStack() {
  const { colors, scheme } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.brand,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false, gestureEnabled: true }} />
    </ThemeProvider>
  );
}
