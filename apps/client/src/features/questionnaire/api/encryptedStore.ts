import type { KeyValueStore } from '../../../platform/keyValueStore';

/** The slice of Web Crypto the cipher uses; `globalThis.crypto` has it where AES-GCM is installed. */
export interface CryptoLike {
  subtle: {
    importKey(
      format: 'raw',
      data: Uint8Array,
      algorithm: 'AES-GCM',
      extractable: boolean,
      usages: string[],
    ): Promise<unknown>;
    encrypt(
      algorithm: { name: 'AES-GCM'; iv: Uint8Array },
      key: unknown,
      data: Uint8Array,
    ): Promise<ArrayBuffer>;
    decrypt(
      algorithm: { name: 'AES-GCM'; iv: Uint8Array },
      key: unknown,
      data: Uint8Array,
    ): Promise<ArrayBuffer>;
  };
  getRandomValues<T extends Uint8Array>(array: T): T;
}

/** Where the data key lives (the platform secure store: keystore on a phone). */
export const QUEUE_KEY_NAME = 'queue.dataKey';
const PREFIX = 'v1.';
const KEY_BYTES = 32;
const IV_BYTES = 12;

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The Web Crypto of this runtime when it can do AES-GCM; null otherwise (Hermes has none without a module). */
export function runtimeCrypto(): CryptoLike | null {
  const c = (globalThis as { crypto?: Partial<CryptoLike> }).crypto;
  return typeof c?.subtle?.importKey === 'function' && typeof c.getRandomValues === 'function'
    ? (c as CryptoLike)
    : null;
}

interface KeyCache {
  key?: Promise<unknown>;
}

/** Reads the data key from the keystore, making and saving it on first use. */
async function importDataKey(keys: KeyValueStore, crypto: CryptoLike): Promise<unknown> {
  let raw = await keys.get(QUEUE_KEY_NAME);
  if (!raw) {
    raw = toBase64(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
    await keys.set(QUEUE_KEY_NAME, raw);
  }
  return crypto.subtle.importKey('raw', fromBase64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/**
 * A store that encrypts every value with AES-256-GCM before it reaches `inner`. The random 256-bit
 * key is made on first use and kept in `keys` (the keystore), never next to the data in plain text.
 * A fresh 96-bit IV per write; the stored text is `v1.<iv>.<ciphertext+tag>` in base64.
 * A value that cannot be decrypted (wrong key, damaged) reads as absent and is removed.
 */
export function createEncryptedStore(
  inner: KeyValueStore,
  keys: KeyValueStore,
  crypto: CryptoLike,
): KeyValueStore {
  const cache: KeyCache = {};
  return {
    async get(name) {
      const packed = await inner.get(name);
      if (packed === null) return null;
      try {
        if (!packed.startsWith(PREFIX)) throw new Error('not encrypted');
        const [iv, data] = packed.slice(PREFIX.length).split('.');
        if (!iv || !data) throw new Error('damaged');
        const plain = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: fromBase64(iv) },
          await (cache.key ??= importDataKey(keys, crypto)),
          fromBase64(data),
        );
        return new TextDecoder().decode(plain);
      } catch {
        await inner.remove(name);
        return null;
      }
    },
    async set(name, value) {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        await (cache.key ??= importDataKey(keys, crypto)),
        new TextEncoder().encode(value),
      );
      await inner.set(name, `${PREFIX}${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`);
    },
    remove: (name) => inner.remove(name),
  };
}
