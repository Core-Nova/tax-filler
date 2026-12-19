import type { ScreenPrivacy } from '../types';

interface ScreenCaptureModule {
  preventScreenCaptureAsync(key?: string): Promise<void>;
  allowScreenCaptureAsync(key?: string): Promise<void>;
}

// Loaded on first use so a missing module fails at the call, not when the app starts.
function capture(): ScreenCaptureModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-screen-capture') as ScreenCaptureModule;
}

/** Android: FLAG_SECURE (also hides the screen in the recent-apps list). iOS: screenshots and recordings are blanked. */
export function createNativeScreenPrivacy(): ScreenPrivacy {
  return {
    available: true,
    preventCapture: async (key) => {
      try {
        await capture().preventScreenCaptureAsync(key);
      } catch {
        // the screen stays capturable; nothing else to do
      }
    },
    allowCapture: async (key) => {
      try {
        await capture().allowScreenCaptureAsync(key);
      } catch {
        // nothing to undo
      }
    },
  };
}
