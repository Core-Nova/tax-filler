import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  type CryptoLike,
  QUEUE_KEY_NAME,
  createEncryptedStore,
  runtimeCrypto,
} from '../src/features/questionnaire/api/encryptedStore';
import { createPersistentStore } from '../src/features/questionnaire/api/persistentStore';
import { createFakePlatform } from '../src/platform/testing';

const crypto = webcrypto as unknown as CryptoLike;
const SECRET = '{"key":"income.employment","value":"12345.67"}';

function raw() {
  const data = new Map<string, string>();
  return {
    data,
    store: {
      get: async (k: string) => data.get(k) ?? null,
      set: async (k: string, v: string) => void data.set(k, v),
      remove: async (k: string) => void data.delete(k),
    },
  };
}

describe('encrypted queue store', () => {
  it('stores ciphertext, never the payload, and reads it back', async () => {
    const { data, store } = raw();
    const enc = createEncryptedStore(store, store, crypto);
    await enc.set('queue', SECRET);
    const stored = data.get('queue') ?? '';
    expect(stored.startsWith('v1.')).toBe(true);
    expect(stored).not.toContain('12345');
    expect(await enc.get('queue')).toBe(SECRET);
    expect(data.has(QUEUE_KEY_NAME)).toBe(true);
  });

  it('uses a fresh IV for every write', async () => {
    const { data, store } = raw();
    const enc = createEncryptedStore(store, store, crypto);
    await enc.set('a', SECRET);
    await enc.set('b', SECRET);
    expect(data.get('a')).not.toBe(data.get('b'));
  });

  it('reads with the same key after a restart (a new store over the same keys)', async () => {
    const { store } = raw();
    await createEncryptedStore(store, store, crypto).set('queue', SECRET);
    expect(await createEncryptedStore(store, store, crypto).get('queue')).toBe(SECRET);
  });

  it('drops a value that was tampered with or made with another key', async () => {
    const { data, store } = raw();
    const enc = createEncryptedStore(store, store, crypto);
    await enc.set('queue', SECRET);
    data.set('queue', `${data.get('queue')}AA`);
    expect(await enc.get('queue')).toBeNull();
    expect(data.has('queue')).toBe(false);

    await enc.set('queue', SECRET);
    const other = raw();
    other.data.set('queue', data.get('queue') ?? '');
    expect(await createEncryptedStore(other.store, other.store, crypto).get('queue')).toBeNull();
  });

  it('treats an old plain value as absent', async () => {
    const { data, store } = raw();
    data.set('queue', SECRET);
    expect(await createEncryptedStore(store, store, crypto).get('queue')).toBeNull();
  });
});

describe('persistent store choice', () => {
  it('writes nothing to the secure storage on the web (not persistent)', async () => {
    const fake = createFakePlatform();
    const store = createPersistentStore({ ...fake.secureStorage, persistent: false }, crypto);
    await store.set('queue', SECRET);
    expect(await store.get('queue')).toBe(SECRET);
    expect(fake.stored.size).toBe(0);
  });

  it('encrypts on a phone with AES-GCM', async () => {
    const fake = createFakePlatform();
    const store = createPersistentStore({ ...fake.secureStorage, persistent: true }, crypto);
    await store.set('queue', SECRET);
    expect(fake.stored.get('queue')).not.toContain('12345');
    expect(await store.get('queue')).toBe(SECRET);
  });

  it('falls back to the keystore alone when the runtime has no AES-GCM', async () => {
    const fake = createFakePlatform();
    const store = createPersistentStore({ ...fake.secureStorage, persistent: true }, null);
    await store.set('queue', SECRET);
    expect(fake.stored.get('queue')).toBe(SECRET);
  });

  it('finds the runtime crypto only when it can do AES-GCM', () => {
    expect(runtimeCrypto()).not.toBeNull();
  });
});
