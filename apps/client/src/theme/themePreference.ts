import { createDefaultAdapters } from '../platform/defaultAdapters';
import type { KeyValueStore } from '../features/questionnaire/model/keyValueStore';
import { THEME_STORAGE_KEY, type ThemeMode, parseThemeMode } from './themeMode';

/** Browser storage when the page has it (a theme choice is not personal data); otherwise the app's keystore storage. */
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

function keystoreStore(): KeyValueStore {
  const storage = createDefaultAdapters().secureStorage;
  return {
    get: (key) => storage.getItem(key),
    set: (key, value) => storage.setItem(key, value),
    remove: (key) => storage.removeItem(key),
  };
}

export function defaultThemeStore(): KeyValueStore {
  return browserStore() ?? keystoreStore();
}

/** Reads the saved choice; a failed read counts as "system". */
export async function loadThemeMode(
  store: KeyValueStore = defaultThemeStore(),
): Promise<ThemeMode> {
  try {
    return parseThemeMode(await store.get(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

/** Saves the choice; a failed write is ignored (the choice then lasts until the app closes). */
export async function saveThemeMode(
  mode: ThemeMode,
  store: KeyValueStore = defaultThemeStore(),
): Promise<void> {
  try {
    await store.set(THEME_STORAGE_KEY, mode);
  } catch {
    // nothing to do
  }
}
