import type { SecureStorage } from '../types';

interface SecureStoreModule {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

// Loaded on first use so a missing module fails at the call, not when the app starts.
function store(): SecureStoreModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-secure-store') as SecureStoreModule;
}

/** iOS Keychain / Android Keystore through expo-secure-store. */
export function createNativeSecureStorage(): SecureStorage {
  return {
    available: true,
    persistent: true,
    getItem: (key) => store().getItemAsync(key),
    setItem: (key, value) => store().setItemAsync(key, value),
    removeItem: (key) => store().deleteItemAsync(key),
  };
}
