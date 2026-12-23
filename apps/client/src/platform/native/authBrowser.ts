import type * as CryptoTypes from 'expo-crypto';
import type * as WebBrowserTypes from 'expo-web-browser';
import type { AuthBrowser } from '../types';

type WebBrowserModule = typeof WebBrowserTypes;
type CryptoModule = typeof CryptoTypes;

// Loaded on first use, as the other Expo modules here: a missing module fails at the call, not at start.
function webBrowser(): WebBrowserModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-web-browser') as WebBrowserModule;
}
function crypto(): CryptoModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-crypto') as CryptoModule;
}

const STATE_BYTES = 24;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The four base64url characters of a 24-bit group. */
function quartet(n: number): string {
  return (
    ALPHABET.charAt((n >> 18) & 63) +
    ALPHABET.charAt((n >> 12) & 63) +
    ALPHABET.charAt((n >> 6) & 63) +
    ALPHABET.charAt(n & 63)
  );
}

/** RFC 4648 base64url without padding of whole 3-byte groups: 24 bytes are 32 characters of `[A-Za-z0-9_-]`. */
function base64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i + 2 < bytes.length; i += 3) {
    out += quartet(((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0));
  }
  return out;
}

/**
 * The system browser (ASWebAuthenticationSession on iOS, Custom Tabs on Android) through expo-web-browser's auth session:
 * it closes by itself when identity sends it to the app's redirect URI and hands that address back. It shares the
 * browser's cookies (not an ephemeral session), so identity's own sign-in from the app's sign-in is there when a step
 * needs it. Never a web view inside the app.
 */
export function createNativeAuthBrowser(
  loadBrowser: () => WebBrowserModule = webBrowser,
  loadCrypto: () => CryptoModule = crypto,
): AuthBrowser {
  return {
    available: true,
    newState: () => base64Url(loadCrypto().getRandomBytes(STATE_BYTES)),
    async open(url, returnUrl) {
      const result = await loadBrowser().openAuthSessionAsync(url, returnUrl, {
        preferEphemeralSession: false,
      });
      return result.type === 'success' ? result.url : null;
    },
  };
}
