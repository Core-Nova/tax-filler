import { createDefaultAdapters } from '../../../platform/defaultAdapters';
import type { KeyValueStore } from '../model/keyValueStore';

/**
 * The offline queue's storage is the platform secure storage (MB02): the keystore on a phone, memory
 * only on the web (never localStorage: the answers are tax data). Metro picks the phone or web
 * adapters, so this one file serves both.
 */
export function createPersistentStore(): KeyValueStore {
  const storage = createDefaultAdapters().secureStorage;
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => storage.setItem(key, value),
    remove: (key) => storage.removeItem(key),
  };
}
