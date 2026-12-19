import type { KeyValueStore } from '../../../platform/keyValueStore';

/** The person's choice to lock the app with biometrics. A switch, not a secret; kept in the keystore storage with the rest. */
export const LOCK_PREFERENCE_KEY = 'taxfiller.settings.biometricUnlock';

export async function loadLockPreference(store: KeyValueStore): Promise<boolean> {
  try {
    return (await store.get(LOCK_PREFERENCE_KEY)) === 'on';
  } catch {
    return false;
  }
}

/** A failed write is ignored: the choice then lasts until the app closes. */
export async function saveLockPreference(store: KeyValueStore, on: boolean): Promise<void> {
  try {
    if (on) await store.set(LOCK_PREFERENCE_KEY, 'on');
    else await store.remove(LOCK_PREFERENCE_KEY);
  } catch {
    // nothing to do
  }
}
