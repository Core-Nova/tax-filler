import type { ScreenPrivacy } from '../types';

/** The browser cannot stop a screenshot; the session cookie and the sign-in page are the protection. */
export function createWebScreenPrivacy(): ScreenPrivacy {
  return {
    available: false,
    preventCapture: () => Promise.resolve(),
    allowCapture: () => Promise.resolve(),
  };
}
