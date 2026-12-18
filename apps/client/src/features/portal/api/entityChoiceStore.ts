import { createDefaultAdapters } from '../../../platform/defaultAdapters';
import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';
import { ENTITY_CHOICE_KEY, parseRecentEntities } from '../model/entities';

/** Browser storage when the page has it (entity ids are not personal data); otherwise the app's keystore storage. */
function browserStore(): KeyValueStore | null {
  try {
    const ls = typeof localStorage === 'undefined' ? null : localStorage;
    if (!ls) return null;
    return {
      get: (key) => Promise.resolve(ls.getItem(key)),
      set: (key, value) => Promise.resolve(ls.setItem(key, value)),
      remove: (key) => Promise.resolve(ls.removeItem(key)),
    };
  } catch {
    return null; // storage blocked by the browser
  }
}

/** Where the portal keeps the entities a person chose on this device (AF27). */
export function defaultEntityChoiceStore(): KeyValueStore {
  const browser = browserStore();
  if (browser) return browser;
  const storage = createDefaultAdapters().secureStorage;
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => storage.setItem(key, value),
    remove: (key) => storage.removeItem(key),
  };
}

/** The remembered entity ids, newest first; a failed read is none. */
export async function loadRecentEntities(store: KeyValueStore): Promise<string[]> {
  try {
    return parseRecentEntities(await store.get(ENTITY_CHOICE_KEY));
  } catch {
    return [];
  }
}

/** Saves the list; a failed write is ignored (the choice then lasts until the app closes). */
export async function saveRecentEntities(store: KeyValueStore, recent: string[]): Promise<void> {
  try {
    await store.set(ENTITY_CHOICE_KEY, JSON.stringify(recent));
  } catch {
    // nothing to do
  }
}
