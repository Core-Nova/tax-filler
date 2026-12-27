import type { SecureStorage } from '../../../platform/types';
import { parseRecentTypes } from '../model/recentTypes';

/** A failed read is an empty list: the picker works without it. */
export async function loadRecentTypes(store: SecureStorage, key: string): Promise<string[]> {
  try {
    return parseRecentTypes(await store.getItem(key));
  } catch {
    return [];
  }
}

/** A failed write is ignored: the list then lasts until the page closes. */
export async function saveRecentTypes(
  store: SecureStorage,
  key: string,
  recent: string[],
): Promise<void> {
  try {
    await store.setItem(key, JSON.stringify(recent));
  } catch {
    // nothing to do
  }
}
