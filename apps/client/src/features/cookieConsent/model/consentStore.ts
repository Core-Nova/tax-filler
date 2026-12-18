import { type ConsentPurpose, type ConsentRecord, allows } from './consent';

/**
 * What the app currently knows about the person's cookie choice. A tiny external store (like the flag store), so
 * `isAllowed` can be called from anywhere, also outside React, and the banner, the footer link and the Account row
 * share one state. `loaded` is false until the stored record has been read (nothing is shown before that).
 */
export interface ConsentState {
  loaded: boolean;
  record: ConsentRecord | null;
  /** The settings panel was asked for (footer link, Account row, or "Settings" on the banner). */
  settingsOpen: boolean;
}

const initial: ConsentState = { loaded: false, record: null, settingsOpen: false };
let state: ConsentState = initial;
const listeners = new Set<() => void>();

function update(next: Partial<ConsentState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const getConsentState = (): ConsentState => state;

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const setConsentLoaded = (record: ConsentRecord | null): void =>
  update({ loaded: true, record });
export const setConsentRecord = (record: ConsentRecord): void => update({ record });
export const openCookieSettings = (): void => update({ settingsOpen: true });
export const closeCookieSettings = (): void => update({ settingsOpen: false });

/** Back to "nothing known" (tests, and when the switch is turned off). */
export function resetConsent(): void {
  update({ ...initial });
}

/**
 * The one question every piece of non-essential code must ask before it stores something in the browser or calls
 * a third party: may I do this for this purpose? False when there is no stored decision, when the decision is
 * from an older policy version, when the person said no, and while the stored record has not been read yet.
 */
export function isAllowed(purpose: ConsentPurpose): boolean {
  return allows(state.record, purpose);
}
