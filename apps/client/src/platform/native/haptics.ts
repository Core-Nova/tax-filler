import type { Haptics, ImpactStyle, NotificationKind } from '../types';

interface HapticsModule {
  impactAsync(style: string): Promise<void>;
  notificationAsync(type: string): Promise<void>;
  selectionAsync(): Promise<void>;
}

// expo-haptics enum values, as strings so this file needs no import of the enums.
const IMPACT: Record<ImpactStyle, string> = { light: 'light', medium: 'medium', heavy: 'heavy' };
const NOTIFY: Record<NotificationKind, string> = {
  success: 'success',
  warning: 'warning',
  error: 'error',
};

function haptics(): HapticsModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-haptics') as HapticsModule;
}

/** Haptics never matter enough to fail a screen: errors are swallowed. */
async function quietly(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch {
    // device without a haptic engine
  }
}

export function createNativeHaptics(): Haptics {
  return {
    available: true,
    impact: (style) => quietly(() => haptics().impactAsync(IMPACT[style])),
    notify: (kind) => quietly(() => haptics().notificationAsync(NOTIFY[kind])),
    selection: () => quietly(() => haptics().selectionAsync()),
  };
}
