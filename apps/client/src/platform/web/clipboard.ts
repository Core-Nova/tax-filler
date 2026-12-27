import type { Clipboard } from '../types';

interface NavigatorClipboard {
  clipboard?: { writeText?: (text: string) => Promise<void> };
}

/** The browser's clipboard; it is there on https and localhost only, elsewhere `available` is false. */
export function createWebClipboard(
  nav: NavigatorClipboard | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): Clipboard {
  return {
    available: typeof nav?.clipboard?.writeText === 'function',
    copy: async (text) => {
      try {
        if (!nav?.clipboard?.writeText) return false;
        await nav.clipboard.writeText(text);
        return true;
      } catch {
        return false; // the browser or the person refused
      }
    },
  };
}
