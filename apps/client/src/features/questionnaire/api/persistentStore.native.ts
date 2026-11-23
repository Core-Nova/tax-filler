import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KeyValueStore } from '../model/keyValueStore';

/** Native: AsyncStorage. Only the pending answers go here, never logged. */
export function createPersistentStore(): KeyValueStore {
  return {
    get: (key) => AsyncStorage.getItem(key),
    set: (key, value) => AsyncStorage.setItem(key, value),
    remove: (key) => AsyncStorage.removeItem(key),
  };
}
