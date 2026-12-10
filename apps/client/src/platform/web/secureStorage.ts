import type { SecureStorage } from '../types';

/**
 * In-memory only, on purpose: a token in localStorage or sessionStorage can be read by any
 * script on the page. On the web the session is the BFF's HttpOnly cookie, so nothing needs
 * storing here. Values vanish on reload.
 */
export function createWebSecureStorage(): SecureStorage {
  const values = new Map<string, string>();
  return {
    available: true,
    persistent: false,
    getItem: (key) => Promise.resolve(values.get(key) ?? null),
    setItem: (key, value) => {
      values.set(key, value);
      return Promise.resolve();
    },
    removeItem: (key) => {
      values.delete(key);
      return Promise.resolve();
    },
  };
}
