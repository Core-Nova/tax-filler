import type { Biometrics } from '../types';

/** Not offered in the browser: the session cookie and the sign-in page are the protection. */
export function createWebBiometrics(): Biometrics {
  return {
    available: false,
    isEnrolled: () => Promise.resolve(false),
    authenticate: () => Promise.resolve(false),
  };
}
