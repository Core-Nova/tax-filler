import type { Haptics, ImpactStyle, NotificationKind } from '../types';

interface Vibrator {
  vibrate?: (pattern: number | number[]) => boolean;
}

const IMPACT_MS: Record<ImpactStyle, number> = { light: 10, medium: 20, heavy: 40 };
const NOTIFY_PATTERN: Record<NotificationKind, number[]> = {
  success: [10, 30, 10],
  warning: [20, 40, 20],
  error: [40, 30, 40, 30, 40],
};

function buzz(nav: Vibrator | undefined, pattern: number | number[]): Promise<void> {
  nav?.vibrate?.(pattern);
  return Promise.resolve();
}

/** `navigator.vibrate` where the browser has it (Android); otherwise a no-op. */
export function createWebHaptics(
  nav: Vibrator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): Haptics {
  return {
    available: typeof nav?.vibrate === 'function',
    impact: (style) => buzz(nav, IMPACT_MS[style]),
    notify: (kind) => buzz(nav, NOTIFY_PATTERN[kind]),
    selection: () => buzz(nav, 5),
  };
}
