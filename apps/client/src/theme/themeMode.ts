import type { ColorScheme } from './tokens';

/** What the person chose on the settings screen; "system" follows the device. */
export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark'];

export const THEME_STORAGE_KEY = 'tf.theme.mode';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** The stored text as a mode; anything unknown (or nothing) means "system". */
export function parseThemeMode(raw: string | null | undefined): ThemeMode {
  return isThemeMode(raw) ? raw : 'system';
}

/** The scheme to draw with: the choice, or the device's setting (light when the device gives none). */
export function resolveScheme(
  mode: ThemeMode,
  system: 'light' | 'dark' | null | undefined,
): ColorScheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return system === 'dark' ? 'dark' : 'light';
}
