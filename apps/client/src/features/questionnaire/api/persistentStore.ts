import { createDefaultAdapters } from '../../../platform/defaultAdapters';
import type { SecureStorage } from '../../../platform';
import { createMemoryStore, type KeyValueStore } from '../../../platform/keyValueStore';
import { type CryptoLike, createEncryptedStore, runtimeCrypto } from './encryptedStore';

const asStore = (storage: SecureStorage): KeyValueStore => ({
  get: (key) => storage.getItem(key),
  set: (key, value) => storage.setItem(key, value),
  remove: (key) => storage.removeItem(key),
});

/**
 * The offline queue's storage (MB06), chosen by what the platform can keep safely:
 *
 * - Web: memory only. The queued answers are tax data, so nothing is written to localStorage,
 *   IndexedDB or cookies; a reload drops the queue.
 * - Phone with AES-GCM available: the keystore holds the data key, and queued payloads are
 *   encrypted before they are stored.
 * - Phone without it: the keystore (iOS Keychain, Android Keystore) alone, which is already
 *   encrypted at rest. Hermes has no `crypto.subtle`, and `expo-crypto` / `react-native-quick-crypto`
 *   are not installed (they need the network); installing either one turns the encryption on
 *   with no other change, because `runtimeCrypto()` finds it.
 *
 * `storage` and `crypto` are injectable for tests.
 */
export function createPersistentStore(
  storage: SecureStorage = createDefaultAdapters().secureStorage,
  crypto: CryptoLike | null = runtimeCrypto(),
): KeyValueStore {
  if (!storage.available || !storage.persistent) return createMemoryStore();
  const plain = asStore(storage);
  return crypto ? createEncryptedStore(plain, plain, crypto) : plain;
}
