import { type KeyValueStore, createMemoryStore } from '../model/keyValueStore';

function webStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

async function readOne(fallback: KeyValueStore, key: string): Promise<string | null> {
  try {
    return webStorage()?.getItem(key) ?? (await fallback.get(key));
  } catch {
    return fallback.get(key);
  }
}

async function writeOne(fallback: KeyValueStore, key: string, value: string): Promise<void> {
  try {
    const s = webStorage();
    if (s) s.setItem(key, value);
    else await fallback.set(key, value);
  } catch {
    await fallback.set(key, value);
  }
}

async function removeOne(fallback: KeyValueStore, key: string): Promise<void> {
  try {
    webStorage()?.removeItem(key);
  } catch {
    // blocked storage: nothing was stored there
  }
  await fallback.remove(key);
}

/** Web: localStorage (this file is also what tests and Node use); memory when it is blocked. */
export function createPersistentStore(): KeyValueStore {
  const fallback = createMemoryStore();
  return {
    get: (key) => readOne(fallback, key),
    set: (key, value) => writeOne(fallback, key, value),
    remove: (key) => removeOne(fallback, key),
  };
}
