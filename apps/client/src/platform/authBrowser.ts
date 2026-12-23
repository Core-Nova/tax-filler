import type { AuthBrowser } from './types';

/**
 * The web: no system browser to open. The account page navigates its own window to identity and identity sends it back
 * to the web app (`/account/security`). Phones get `authBrowser.native.ts`.
 */
export function createAuthBrowser(): AuthBrowser {
  return {
    available: false,
    newState: () => {
      throw new Error('auth_browser_unavailable_on_web');
    },
    open: () => Promise.reject(new Error('auth_browser_unavailable_on_web')),
  };
}
