import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';
import { useFlag } from '../../flags/useFlag';
import { defaultConsentStore, loadConsent, saveConsent } from '../api/consentStorage';
import {
  type Clock,
  type ConsentPurpose,
  type ConsentRecord,
  allows,
  applicablePurposes,
  buildRecord,
  isCurrent,
  systemClock,
} from '../model/consent';
import {
  type ConsentState,
  closeCookieSettings,
  getConsentState,
  resetConsent,
  setConsentLoaded,
  setConsentRecord,
  subscribeConsent,
} from '../model/consentStore';

/** The switch is on and this target has a purpose to ask about (web today; phones have no cookies, V09). */
export function useConsentActive(): boolean {
  const flag = useFlag('cookies.consent_banner');
  return flag && applicablePurposes(Platform.OS === 'web').length > 0;
}

export function useConsentState(): ConsentState {
  return useSyncExternalStore(subscribeConsent, getConsentState, getConsentState);
}

/** `isAllowed(purpose)` for a component: re-renders when the person's choice is read or changed. */
export function useConsentAllows(purpose: ConsentPurpose): boolean {
  return allows(useConsentState().record, purpose);
}

export interface CookieConsentController {
  /** Show the first-visit banner (no current decision). */
  banner: boolean;
  /** Show the settings panel (asked for, from the banner, the footer or Account). */
  settings: boolean;
  /** The decision to start the switches from: the current record, else everything off. */
  record: ConsentRecord | null;
  save(purposes: Record<ConsentPurpose, boolean>): void;
}

/**
 * Loads the stored record once the switch is on (nothing is read, written or shown while it is off), and turns the
 * person's answers into stored records. Storage and clock are injected; the app passes neither.
 */
export function useCookieConsent(
  store: KeyValueStore | null | undefined,
  clock: Clock = systemClock,
): CookieConsentController {
  const active = useConsentActive();
  const state = useConsentState();
  useEffect(() => {
    if (!active) {
      resetConsent();
      return undefined;
    }
    let live = true;
    void loadConsent(store === undefined ? defaultConsentStore() : store).then((record) => {
      if (live) setConsentLoaded(record);
    });
    return () => {
      live = false;
    };
  }, [active, store]);

  const save = useCallback(
    (purposes: Record<ConsentPurpose, boolean>) => {
      const record = buildRecord(purposes, clock);
      setConsentRecord(record);
      closeCookieSettings();
      void saveConsent(store === undefined ? defaultConsentStore() : store, record);
    },
    [clock, store],
  );

  const ready = active && state.loaded;
  return {
    banner: ready && !isCurrent(state.record),
    settings: ready && state.settingsOpen,
    record: isCurrent(state.record) ? state.record : null,
    save,
  };
}
