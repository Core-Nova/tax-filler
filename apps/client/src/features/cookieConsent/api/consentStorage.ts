import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';
import { CONSENT_STORAGE_KEY, type ConsentRecord, parseConsent } from '../model/consent';

/**
 * First-party browser storage for the consent record. The record is strictly necessary (without it the banner would
 * ask on every page) and carries no identifier. Phones have no cookies, so nothing is stored there: `null`.
 * Same shape as the theme and entity stores; the web keystore adapter keeps nothing between visits, so it cannot serve.
 */
export function defaultConsentStore(): KeyValueStore | null {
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

/** The stored record; a failed read is no decision. */
export async function loadConsent(store: KeyValueStore | null): Promise<ConsentRecord | null> {
  if (!store) return null;
  try {
    return parseConsent(await store.get(CONSENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Saves the record; a failed write is ignored (the choice then lasts until the page is closed). */
export async function saveConsent(
  store: KeyValueStore | null,
  record: ConsentRecord,
): Promise<void> {
  if (!store) return;
  try {
    await store.set(CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // nothing to do
  }
}
